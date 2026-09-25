package shub.smartContest.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import shub.smartContest.entity.*;
import shub.smartContest.repository.*;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Pre-processes proctoring data from existing tables into chart-ready JSON
 * snapshots stored in the analytics_snapshots table. This service only READS
 * from existing proctoring/contest tables and WRITES to the new analytics table.
 */
@Service
@Transactional
public class AnalyticsService {

    private static final String RISK_TIMELINE = "RISK_TIMELINE";
    private static final String VIOLATION_BREAKDOWN = "VIOLATION_BREAKDOWN";
    private static final String DEVICE_STATS = "DEVICE_STATS";
    private static final String CONTEST_OVERVIEW = "CONTEST_OVERVIEW";

    private final AnalyticsSnapshotRepository snapshotRepository;
    private final ProctoringSessionRepository sessionRepository;
    private final ProctoringAnalysisRepository analysisRepository;
    private final ProctoringEventRepository eventRepository;
    private final ProctoringImageRepository imageRepository;
    private final UserRepository userRepository;
    private final SubmissionRepository submissionRepository;
    private final ContestRepository contestRepository;
    private final ObjectMapper objectMapper = new ObjectMapper();

    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("HH:mm:ss");

    public AnalyticsService(
            AnalyticsSnapshotRepository snapshotRepository,
            ProctoringSessionRepository sessionRepository,
            ProctoringAnalysisRepository analysisRepository,
            ProctoringEventRepository eventRepository,
            ProctoringImageRepository imageRepository,
            UserRepository userRepository,
            SubmissionRepository submissionRepository,
            ContestRepository contestRepository) {
        this.snapshotRepository = snapshotRepository;
        this.sessionRepository = sessionRepository;
        this.analysisRepository = analysisRepository;
        this.eventRepository = eventRepository;
        this.imageRepository = imageRepository;
        this.userRepository = userRepository;
        this.submissionRepository = submissionRepository;
        this.contestRepository = contestRepository;
    }

    /**
     * Generate all analytics snapshots for a contest (both per-session and contest-level).
     * Deletes any previous snapshots and regenerates fresh data.
     * Returns the count of snapshots created.
     */
    public int generateContestAnalytics(Long contestId) {
        // Clear old snapshots for this contest
        snapshotRepository.deleteByContestId(contestId);

        List<ProctoringSession> sessions = sessionRepository.findByContestId(contestId);
        int count = 0;

        // Generate per-session snapshots
        for (ProctoringSession session : sessions) {
            count += generateSessionSnapshots(session);
        }

        // Generate contest-level overview snapshot
        count += generateContestOverview(contestId, sessions);

        return count;
    }

    /**
     * Get all snapshots for a specific contest (overview charts).
     */
    public List<AnalyticsSnapshot> getContestSnapshots(Long contestId) {
        return snapshotRepository.findByContestIdAndSnapshotType(contestId, CONTEST_OVERVIEW);
    }

    /**
     * Get all snapshots for a specific session (individual student charts).
     */
    public List<AnalyticsSnapshot> getSessionSnapshots(Long sessionId) {
        return snapshotRepository.findBySessionId(sessionId);
    }

    // ============================================================
    //  Per-Session Snapshot Generators
    // ============================================================

    private int generateSessionSnapshots(ProctoringSession session) {
        int count = 0;

        // 1. Risk Timeline
        String riskTimeline = buildRiskTimeline(session);
        if (riskTimeline != null) {
            saveSnapshot(session.getContestId(), session.getId(), session.getStudentId(),
                    RISK_TIMELINE, riskTimeline);
            count++;
        }

        // 2. Violation Breakdown
        String violationBreakdown = buildViolationBreakdown(session);
        if (violationBreakdown != null) {
            saveSnapshot(session.getContestId(), session.getId(), session.getStudentId(),
                    VIOLATION_BREAKDOWN, violationBreakdown);
            count++;
        }

        // 3. Device Stats
        String deviceStats = buildDeviceStats(session);
        if (deviceStats != null) {
            saveSnapshot(session.getContestId(), session.getId(), session.getStudentId(),
                    DEVICE_STATS, deviceStats);
            count++;
        }

        return count;
    }

    /**
     * Risk Score Over Time — plots each analysis result as a time-series data point.
     */
    private String buildRiskTimeline(ProctoringSession session) {
        List<ProctoringAnalysis> analyses = analysisRepository.findBySessionId(session.getId());
        if (analyses.isEmpty()) return null;

        // Sort by analyzedAt time
        analyses.sort(Comparator.comparing(
                a -> a.getAnalyzedAt() != null ? a.getAnalyzedAt() : a.getCreatedAt(),
                Comparator.nullsLast(Comparator.naturalOrder())
        ));

        List<Map<String, Object>> dataPoints = new ArrayList<>();
        double cumulativeRisk = 0;
        int processedCount = 0;

        for (ProctoringAnalysis analysis : analyses) {
            if (!"COMPLETED".equals(analysis.getAnalysisStatus())) continue;

            processedCount++;
            double risk = analysis.getRiskScore() != null ? analysis.getRiskScore() : 0.0;
            cumulativeRisk += risk;
            double avgRisk = cumulativeRisk / processedCount;

            LocalDateTime time = analysis.getAnalyzedAt() != null ? analysis.getAnalyzedAt() : analysis.getCreatedAt();
            String timeLabel = time != null ? time.format(TIME_FMT) : "Frame " + processedCount;

            Map<String, Object> point = new LinkedHashMap<>();
            point.put("time", timeLabel);
            point.put("riskScore", Math.round(risk * 10.0) / 10.0);
            point.put("avgRisk", Math.round(avgRisk * 10.0) / 10.0);
            point.put("hasViolation", Boolean.TRUE.equals(analysis.getHasViolation()));
            point.put("frameNumber", processedCount);
            dataPoints.add(point);
        }

        if (dataPoints.isEmpty()) return null;

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("chartType", "riskTimeline");
        result.put("title", "Risk Score Over Time");
        result.put("dataPoints", dataPoints);
        result.put("totalFrames", processedCount);
        result.put("maxRisk", dataPoints.stream()
                .mapToDouble(p -> ((Number) p.get("riskScore")).doubleValue())
                .max().orElse(0));
        result.put("avgRisk", Math.round((cumulativeRisk / Math.max(1, processedCount)) * 10.0) / 10.0);

        return toJson(result);
    }

    /**
     * Violation Breakdown — categorizes violations into types for a doughnut chart.
     */
    private String buildViolationBreakdown(ProctoringSession session) {
        List<ProctoringAnalysis> analyses = analysisRepository.findBySessionId(session.getId());
        List<ProctoringEvent> events = eventRepository.findBySessionIdOrderByEventTimeAsc(session.getId());

        Map<String, Integer> violationCounts = new LinkedHashMap<>();

        // Count AI-detected violations from analysis results
        for (ProctoringAnalysis analysis : analyses) {
            if (!"COMPLETED".equals(analysis.getAnalysisStatus())) continue;
            if (!Boolean.TRUE.equals(analysis.getHasViolation())) continue;

            if (Boolean.TRUE.equals(analysis.getMultipleFaces())) {
                violationCounts.merge("Multiple Faces", 1, Integer::sum);
            }
            if (Boolean.FALSE.equals(analysis.getFaceDetected())) {
                violationCounts.merge("No Face Detected", 1, Integer::sum);
            }
            if (Boolean.TRUE.equals(analysis.getPhoneDetected())) {
                violationCounts.merge("Phone Detected", 1, Integer::sum);
            }

            // Parse analysis result for more specific violations
            String resultJson = analysis.getAnalysisResult();
            if (resultJson != null) {
                if (resultJson.contains("looking_away") || resultJson.contains("Looking Away") || resultJson.contains("looking away")) {
                    violationCounts.merge("Looking Away", 1, Integer::sum);
                }
                if (resultJson.contains("Face does not match") || resultJson.contains("Face Mismatch")) {
                    violationCounts.merge("Face Mismatch", 1, Integer::sum);
                }
                if (resultJson.contains("static_photo_spoof") || resultJson.contains("Static photo spoof")) {
                    violationCounts.merge("Liveness Spoof", 1, Integer::sum);
                }
                if (resultJson.contains("Multiple people") || resultJson.contains("multiple_laptops") || resultJson.contains("Multiple laptops")) {
                    violationCounts.merge("Multiple People/Devices", 1, Integer::sum);
                }
            }
        }

        // Count browser violations from events
        for (ProctoringEvent event : events) {
            String type = event.getEventType();
            switch (type) {
                case "TAB_SWITCH": violationCounts.merge("Tab Switch", 1, Integer::sum); break;
                case "EXIT_FULLSCREEN": violationCounts.merge("Exit Fullscreen", 1, Integer::sum); break;
                case "COPY_ATTEMPT": case "CUT_ATTEMPT": case "PASTE_ATTEMPT":
                    violationCounts.merge("Copy/Paste Attempt", 1, Integer::sum); break;
                case "MOBILE_DISCONNECTED": violationCounts.merge("Mobile Disconnected", 1, Integer::sum); break;
                case "SUSPICIOUS_KEY_COMBINATION": violationCounts.merge("Suspicious Keys", 1, Integer::sum); break;
                case "DEVTOOLS_ATTEMPT": violationCounts.merge("DevTools Attempt", 1, Integer::sum); break;
                case "CONTEXT_MENU_BLOCKED": violationCounts.merge("Context Menu", 1, Integer::sum); break;
                case "VOICE_DSA_CHEATING": violationCounts.merge("Voice Cheating Flag", 1, Integer::sum); break;
                default: break;
            }
        }

        // Also count clean frames
        long cleanFrames = analyses.stream()
                .filter(a -> "COMPLETED".equals(a.getAnalysisStatus()))
                .filter(a -> !Boolean.TRUE.equals(a.getHasViolation()) || (a.getRiskScore() != null && a.getRiskScore() == 0))
                .count();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("chartType", "violationBreakdown");
        result.put("title", "Violation Category Breakdown");
        result.put("categories", violationCounts);
        result.put("cleanFrames", cleanFrames);
        result.put("totalViolations", violationCounts.values().stream().mapToInt(Integer::intValue).sum());

        return toJson(result);
    }

    /**
     * Device Stats — comparison of laptop vs mobile analysis results.
     */
    private String buildDeviceStats(ProctoringSession session) {
        List<ProctoringImage> images = imageRepository.findBySessionIdOrderBySequenceNumberAsc(session.getId());
        List<ProctoringAnalysis> analyses = analysisRepository.findBySessionId(session.getId());

        // Build a map from imageId to analysis
        Map<Long, ProctoringAnalysis> analysisMap = new HashMap<>();
        for (ProctoringAnalysis a : analyses) {
            analysisMap.put(a.getImageId(), a);
        }

        Map<String, Integer> devicePhotoCount = new LinkedHashMap<>();
        Map<String, Integer> deviceClean = new LinkedHashMap<>();
        Map<String, Integer> deviceFlagged = new LinkedHashMap<>();
        Map<String, Integer> devicePending = new LinkedHashMap<>();

        for (ProctoringImage img : images) {
            String deviceLabel = getDeviceLabel(img.getDeviceType());
            devicePhotoCount.merge(deviceLabel, 1, Integer::sum);

            ProctoringAnalysis analysis = analysisMap.get(img.getId());
            if (analysis == null || "PENDING".equals(analysis.getAnalysisStatus()) || "PROCESSING".equals(analysis.getAnalysisStatus())) {
                devicePending.merge(deviceLabel, 1, Integer::sum);
            } else if ("COMPLETED".equals(analysis.getAnalysisStatus())) {
                if (Boolean.TRUE.equals(analysis.getHasViolation()) && analysis.getRiskScore() != null && analysis.getRiskScore() > 0) {
                    deviceFlagged.merge(deviceLabel, 1, Integer::sum);
                } else {
                    deviceClean.merge(deviceLabel, 1, Integer::sum);
                }
            } else {
                devicePending.merge(deviceLabel, 1, Integer::sum);
            }
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("chartType", "deviceStats");
        result.put("title", "Device Analysis Breakdown");
        result.put("devices", devicePhotoCount.keySet());
        result.put("photoCount", devicePhotoCount);
        result.put("clean", deviceClean);
        result.put("flagged", deviceFlagged);
        result.put("pending", devicePending);
        result.put("totalPhotos", images.size());

        return toJson(result);
    }

    // ============================================================
    //  Contest-Level Overview Snapshot Generator
    // ============================================================

    private int generateContestOverview(Long contestId, List<ProctoringSession> sessions) {
        if (sessions.isEmpty()) return 0;

        Contest contest = contestRepository.findById(contestId).orElse(null);
        String contestTitle = contest != null ? contest.getTitle() : "Contest " + contestId;
        int scheduledDurationMinutes = (contest != null && contest.getDuration() != null) ? contest.getDuration() : 120;

        List<Submission> contestSubmissions = submissionRepository.findByContestId(contestId);
        Map<Long, List<Submission>> submissionsByUser = contestSubmissions.stream()
                .collect(Collectors.groupingBy(Submission::getUserId));

        // Build per-student summary data
        List<Map<String, Object>> studentData = new ArrayList<>();
        int verifiedCount = 0, underReviewCount = 0, highRiskCount = 0;
        List<Double> allRiskScores = new ArrayList<>();

        for (ProctoringSession session : sessions) {
            User student = userRepository.findById(session.getStudentId()).orElse(null);
            String username = student != null ? student.getUsername() : "Student " + session.getStudentId();

            List<ProctoringAnalysis> analyses = analysisRepository.findBySessionId(session.getId());
            List<ProctoringEvent> events = eventRepository.findBySessionIdOrderByEventTimeAsc(session.getId());

            // Compute risk (same logic as ProctoringService but simplified for snapshot)
            double aiRisk = computeSimpleRisk(analyses, events);

            // Photo quota penalty
            double missingPhotoPenalty = 0.0;
            if (session.getStartedAt() != null) {
                LocalDateTime sessionEnd = session.getEndedAt() != null ? session.getEndedAt() : LocalDateTime.now();
                long elapsedSeconds = Math.max(0, java.time.Duration.between(session.getStartedAt(), sessionEnd).getSeconds());
                long maxContestSeconds = scheduledDurationMinutes * 60L;
                long activeSeconds = Math.min(elapsedSeconds, maxContestSeconds);
                int expectedTotal = (int) (activeSeconds / 5) * 2;
                int actualPhotos = session.getPhotoCount() != null ? session.getPhotoCount() : 0;
                if (expectedTotal > 0) {
                    double coveragePct = Math.min(100.0, ((double) actualPhotos / (double) expectedTotal) * 100.0);
                    double missingPct = Math.max(0.0, 100.0 - coveragePct);
                    int missingTens = (int) Math.floor(missingPct / 10.0);
                    missingPhotoPenalty = missingTens * 100.0;
                }
            }

            double finalRiskScore = Math.round((aiRisk + missingPhotoPenalty) * 10.0) / 10.0;
            allRiskScores.add(finalRiskScore);

            // Contest score
            List<Submission> userSubs = submissionsByUser.getOrDefault(session.getStudentId(), Collections.emptyList());
            Map<Long, Integer> maxScorePerProblem = new HashMap<>();
            Set<Long> solvedProblems = new HashSet<>();
            for (Submission s : userSubs) {
                if (s.getStatus() == SubmissionStatus.ACCEPTED) solvedProblems.add(s.getProblemId());
                int currentScore = s.getScore() != null ? s.getScore() : 0;
                maxScorePerProblem.put(s.getProblemId(), Math.max(maxScorePerProblem.getOrDefault(s.getProblemId(), 0), currentScore));
            }
            int contestScore = maxScorePerProblem.values().stream().mapToInt(Integer::intValue).sum();

            // Integrity stage
            String stage;
            if (finalRiskScore >= 50.0) {
                stage = "HIGH_RISK";
                highRiskCount++;
            } else if (finalRiskScore >= 20.0) {
                stage = "UNDER_REVIEW";
                underReviewCount++;
            } else {
                stage = "VERIFIED";
                verifiedCount++;
            }

            // Violation count
            long violationCount = events.stream()
                    .filter(e -> List.of("TAB_SWITCH", "EXIT_FULLSCREEN", "COPY_ATTEMPT", "CUT_ATTEMPT",
                            "PASTE_ATTEMPT", "MOBILE_DISCONNECTED", "SUSPICIOUS_KEY_COMBINATION",
                            "DEVTOOLS_ATTEMPT", "CONTEXT_MENU_BLOCKED").contains(e.getEventType()))
                    .count();

            Map<String, Object> studentInfo = new LinkedHashMap<>();
            studentInfo.put("username", username);
            studentInfo.put("studentId", session.getStudentId());
            studentInfo.put("sessionId", session.getId());
            studentInfo.put("riskScore", finalRiskScore);
            studentInfo.put("contestScore", contestScore);
            studentInfo.put("problemsSolved", solvedProblems.size());
            studentInfo.put("integrityStage", stage);
            studentInfo.put("violationCount", violationCount);
            studentInfo.put("photoCount", session.getPhotoCount() != null ? session.getPhotoCount() : 0);
            studentData.add(studentInfo);
        }

        // Sort by risk score descending for the bar chart
        studentData.sort((a, b) -> Double.compare(
                ((Number) b.get("riskScore")).doubleValue(),
                ((Number) a.get("riskScore")).doubleValue()));

        // Build risk distribution histogram (buckets of 10%)
        Map<String, Integer> riskHistogram = new LinkedHashMap<>();
        riskHistogram.put("0-10%", 0);
        riskHistogram.put("10-20%", 0);
        riskHistogram.put("20-30%", 0);
        riskHistogram.put("30-40%", 0);
        riskHistogram.put("40-50%", 0);
        riskHistogram.put("50-60%", 0);
        riskHistogram.put("60-80%", 0);
        riskHistogram.put("80-100%", 0);
        riskHistogram.put("100%+", 0);

        for (double risk : allRiskScores) {
            if (risk < 10) riskHistogram.merge("0-10%", 1, Integer::sum);
            else if (risk < 20) riskHistogram.merge("10-20%", 1, Integer::sum);
            else if (risk < 30) riskHistogram.merge("20-30%", 1, Integer::sum);
            else if (risk < 40) riskHistogram.merge("30-40%", 1, Integer::sum);
            else if (risk < 50) riskHistogram.merge("40-50%", 1, Integer::sum);
            else if (risk < 60) riskHistogram.merge("50-60%", 1, Integer::sum);
            else if (risk < 80) riskHistogram.merge("60-80%", 1, Integer::sum);
            else if (risk <= 100) riskHistogram.merge("80-100%", 1, Integer::sum);
            else riskHistogram.merge("100%+", 1, Integer::sum);
        }

        // Build the complete overview
        Map<String, Object> overview = new LinkedHashMap<>();
        overview.put("chartType", "contestOverview");
        overview.put("title", "Contest Analytics: " + contestTitle);
        overview.put("contestId", contestId);
        overview.put("totalStudents", sessions.size());
        overview.put("students", studentData);

        // Integrity stage pie
        Map<String, Integer> stageCounts = new LinkedHashMap<>();
        stageCounts.put("Verified", verifiedCount);
        stageCounts.put("Under Review", underReviewCount);
        stageCounts.put("High Risk", highRiskCount);
        overview.put("stageDistribution", stageCounts);

        // Risk histogram
        overview.put("riskHistogram", riskHistogram);

        // Scatter data (contestScore vs riskScore)
        List<Map<String, Object>> scatterData = studentData.stream()
                .map(s -> {
                    Map<String, Object> pt = new LinkedHashMap<>();
                    pt.put("x", s.get("contestScore"));
                    pt.put("y", s.get("riskScore"));
                    pt.put("label", s.get("username"));
                    return pt;
                })
                .collect(Collectors.toList());
        overview.put("scatterData", scatterData);

        // Summary stats
        double avgRisk = allRiskScores.isEmpty() ? 0 :
                Math.round(allRiskScores.stream().mapToDouble(Double::doubleValue).average().orElse(0) * 10.0) / 10.0;
        double maxRisk = allRiskScores.isEmpty() ? 0 :
                allRiskScores.stream().mapToDouble(Double::doubleValue).max().orElse(0);
        double minRisk = allRiskScores.isEmpty() ? 0 :
                allRiskScores.stream().mapToDouble(Double::doubleValue).min().orElse(0);
        overview.put("avgRisk", avgRisk);
        overview.put("maxRisk", maxRisk);
        overview.put("minRisk", minRisk);

        saveSnapshot(contestId, null, null, CONTEST_OVERVIEW, toJson(overview));
        return 1;
    }

    // ============================================================
    //  Helper Methods
    // ============================================================

    private double computeSimpleRisk(List<ProctoringAnalysis> analyses, List<ProctoringEvent> events) {
        // AI risk from image analysis
        double totalAiRisk = 0.0;
        int completedCount = 0;
        for (ProctoringAnalysis a : analyses) {
            if ("COMPLETED".equals(a.getAnalysisStatus()) && a.getRiskScore() != null) {
                totalAiRisk += a.getRiskScore();
                completedCount++;
            }
        }
        double avgAiRisk = completedCount > 0 ? totalAiRisk / completedCount : 0.0;

        // Peak risk factor — if any single frame was very high
        double maxSingleRisk = analyses.stream()
                .filter(a -> "COMPLETED".equals(a.getAnalysisStatus()) && a.getRiskScore() != null)
                .mapToDouble(ProctoringAnalysis::getRiskScore)
                .max().orElse(0);

        // Browser, Hardware & Client Forensic violations add to risk
        long browserViolations = events.stream()
                .filter(e -> List.of("TAB_SWITCH", "EXIT_FULLSCREEN", "COPY_ATTEMPT", "CUT_ATTEMPT",
                        "PASTE_ATTEMPT", "SUSPICIOUS_KEY_COMBINATION", "DEVTOOLS_ATTEMPT",
                        "CODE_BURST_PASTE", "TAB_SWITCH_DURATION", "KEYSTROKE_ANOMALY",
                        "UNAUTHORIZED_HARDWARE_DISQUALIFIED", "UNAUTHORIZED_HARDWARE_DETECTED").contains(e.getEventType()))
                .count();

        // Voice cheating flags
        long voiceCheatingFlags = events.stream()
                .filter(e -> "VOICE_DSA_CHEATING".equals(e.getEventType()))
                .count();

        double browserRisk = browserViolations * 5.0;
        double voiceRisk = voiceCheatingFlags * 15.0;

        // Weighted: 50% avg AI + 30% peak + 20% browser/voice
        double combined = (avgAiRisk * 0.5) + (maxSingleRisk * 0.3) + (browserRisk + voiceRisk) * 0.2;
        return Math.round(combined * 10.0) / 10.0;
    }

    private String getDeviceLabel(DeviceType deviceType) {
        if (deviceType == null) return "Unknown";
        switch (deviceType) {
            case LAPTOP: return "Laptop";
            case MOBILE_FRONT: return "Phone (Selfie)";
            case MOBILE_BACK: return "Phone (Room)";
            case MOBILE: return "Phone";
            default: return deviceType.name();
        }
    }

    private void saveSnapshot(Long contestId, Long sessionId, Long studentId, String type, String data) {
        AnalyticsSnapshot snapshot = AnalyticsSnapshot.builder()
                .contestId(contestId)
                .sessionId(sessionId)
                .studentId(studentId)
                .snapshotType(type)
                .snapshotData(data)
                .generatedAt(LocalDateTime.now())
                .build();
        snapshotRepository.save(snapshot);
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "{}";
        }
    }
}
