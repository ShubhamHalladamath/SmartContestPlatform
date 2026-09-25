package shub.smartContest.service;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import shub.smartContest.dto.proctoring.*;
import shub.smartContest.entity.*;
import shub.smartContest.exception.ForbiddenException;
import shub.smartContest.exception.ResourceNotFoundException;
import shub.smartContest.repository.*;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
@Transactional
public class ProctoringService {

    private final ProctoringSessionRepository sessionRepository;
    private final ProctoringImageRepository imageRepository;
    private final ProctoringEventRepository eventRepository;
    private final ProctoringAnalysisRepository analysisRepository;
    private final ContestRepository contestRepository;
    private final UserRepository userRepository;
    private final ImageStorageService storageService;
    private final ProctoringAnalysisService analysisService;
    private final ProctoringKafkaProducer kafkaProducer;
    private final SubmissionRepository submissionRepository;
    private final ProctoringAiClient aiClient;

    public ProctoringService(ProctoringSessionRepository sessionRepository,
            ProctoringImageRepository imageRepository,
            ProctoringEventRepository eventRepository,
            ProctoringAnalysisRepository analysisRepository,
            ContestRepository contestRepository,
            UserRepository userRepository,
            ImageStorageService storageService,
            ProctoringAnalysisService analysisService,
            ProctoringKafkaProducer kafkaProducer,
            SubmissionRepository submissionRepository,
            ProctoringAiClient aiClient) {
        this.sessionRepository = sessionRepository;
        this.imageRepository = imageRepository;
        this.eventRepository = eventRepository;
        this.analysisRepository = analysisRepository;
        this.contestRepository = contestRepository;
        this.userRepository = userRepository;
        this.storageService = storageService;
        this.analysisService = analysisService;
        this.kafkaProducer = kafkaProducer;
        this.submissionRepository = submissionRepository;
        this.aiClient = aiClient;
    }

    /**
     * Creates a new proctoring session for a student in a contest.
     */
    public ProctoringSessionResponse createSession(Long contestId, Long studentId) {
        Contest contest = contestRepository.findById(contestId)
                .orElseThrow(() -> new ResourceNotFoundException("Contest not found"));

        // Reuse existing session if it already exists for this contest and student
        Optional<ProctoringSession> existing = sessionRepository.findByContestIdAndStudentId(contestId, studentId);
        if (existing.isPresent()) {
            ProctoringSession session = existing.get();
            // Reset status back to CREATED for a fresh start
            session.setStatus(ProctoringSessionStatus.CREATED);
            session.setPairingToken(UUID.randomUUID().toString());
            session.setStartedAt(null);
            session.setEndedAt(null);
            session.setMobileConnectedAt(null);
            session.setLastLaptopPhotoAt(null);
            session.setLastMobilePhotoAt(null);
            session.setPhotoCount(0);
            session = sessionRepository.save(session);
            logEvent(session.getId(), studentId, contestId, "PROCTORING_CREATED", "Session re-created/reset");
            return mapToResponse(session);
        }

        ProctoringSession session = ProctoringSession.builder()
                .contestId(contestId)
                .studentId(studentId)
                .pairingToken(UUID.randomUUID().toString())
                .status(ProctoringSessionStatus.CREATED)
                .photoCount(0)
                .build();

        session = sessionRepository.save(session);
        logEvent(session.getId(), studentId, contestId, "PROCTORING_CREATED", "New session created");
        return mapToResponse(session);
    }

    /**
     * Gets the active proctoring session for a student in a contest without
     * resetting it.
     */
    public ProctoringSessionResponse getActiveSession(Long contestId, Long studentId) {
        ProctoringSession session = sessionRepository.findByContestIdAndStudentId(contestId, studentId)
                .orElseThrow(() -> new ResourceNotFoundException("No active proctoring session found"));
        return mapToResponse(session);
    }

    /**
     * Immediately verifies that a captured demo photo has exactly one face before accepting it.
     */
    public VerifyDemoPhotoResponse verifyDemoPhoto(VerifyDemoPhotoRequest request, Long studentId) {
        if (request.getSessionId() != null) {
            ProctoringSession session = sessionRepository.findById(request.getSessionId()).orElse(null);
            if (session != null && !session.getStudentId().equals(studentId)) {
                throw new ForbiddenException("Unauthorized session access");
            }
        }

        if (request.getImage() == null || request.getImage().isBlank()) {
            return VerifyDemoPhotoResponse.builder()
                    .valid(false)
                    .faceCount(0)
                    .message("No image payload provided.")
                    .build();
        }

        try {
            String base64Str = request.getImage();
            if (base64Str.contains(",")) {
                base64Str = base64Str.split(",")[1];
            }
            byte[] imageBytes = java.util.Base64.getMimeDecoder().decode(base64Str);

            JsonNode res = aiClient.verifySingleFace(imageBytes);
            if (res != null) {
                boolean ok = res.path("ok").asBoolean(false);
                int faceCount = res.path("face_count").asInt(0);
                String message = res.path("message").asText("Face verification completed.");
                return VerifyDemoPhotoResponse.builder()
                        .valid(ok)
                        .faceCount(faceCount)
                        .message(message)
                        .build();
            }
            return VerifyDemoPhotoResponse.builder()
                    .valid(false)
                    .faceCount(0)
                    .message("AI verification service unreachable.")
                    .build();
        } catch (Exception e) {
            return VerifyDemoPhotoResponse.builder()
                    .valid(false)
                    .faceCount(0)
                    .message("Verification error: " + e.getMessage())
                    .build();
        }
    }

    /**
     * Saves the 5 initial camera demo verification photos.
     */
    public void uploadDemoPhotos(DemoPhotosRequest request, Long studentId) {
        ProctoringSession session = sessionRepository.findById(request.getSessionId())
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        if (!session.getStudentId().equals(studentId)) {
            throw new ForbiddenException("Unauthorized session access");
        }

        List<String> images = request.getImages();
        if (images == null || images.size() < 5) {
            throw new IllegalArgumentException("Must provide exactly 5 demo images");
        }

        // Save each demo photo, and use the first one with a clean single face to
        // enroll a reference face embedding for face-match checks during the contest.
        boolean enrolled = false;
        for (int i = 0; i < 5; i++) {
            try {
                String base64Str = images.get(i);
                if (base64Str.contains(",")) {
                    base64Str = base64Str.split(",")[1];
                }
                byte[] imageBytes = java.util.Base64.getMimeDecoder().decode(base64Str);

                String relativePath = storageService.saveImage(
                        session.getContestId(),
                        studentId,
                        session.getId(),
                        "demo",
                        i + 1,
                        images.get(i));

                ProctoringImage prImg = ProctoringImage.builder()
                        .sessionId(session.getId())
                        .contestId(session.getContestId())
                        .studentId(studentId)
                        .deviceType(DeviceType.LAPTOP) // Mark demo photos as laptop
                        .captureType(CaptureType.DEMO)
                        .sequenceNumber(-(i + 1)) // Use negative sequence numbers for demo photos
                        .capturedAt(LocalDateTime.now())
                        .imagePath(relativePath)
                        .imageData(imageBytes)
                        .uploadStatus("SUCCESS")
                        .build();

                imageRepository.save(prImg);
                System.out.println("[Proctoring Database Log] Saved DEMO photo #" + (i + 1)
                        + " from LAPTOP. Session ID: " + session.getId() + ", Student ID: " + studentId + ", Size: "
                        + imageBytes.length + " bytes");

                if (!enrolled) {
                    enrolled = analysisService.tryEnroll(session.getId().toString(), imageBytes);
                }
            } catch (IOException e) {
                throw new RuntimeException("Failed to save demo image: " + e.getMessage());
            }
        }

        session.setStatus(ProctoringSessionStatus.WAITING_FOR_MOBILE);
        sessionRepository.save(session);
        logEvent(session.getId(), studentId, session.getContestId(), "FIVE_DEMO_PHOTOS_COMPLETED",
                "Completed demo photos");
    }

    /**
     * Mobile fetches session details using pairing token.
     */
    public PairingDetailsResponse verifyPairingToken(String token) {
        ProctoringSession session = sessionRepository.findByPairingToken(token)
                .orElseThrow(() -> new ResourceNotFoundException("Invalid or expired pairing token"));

        if (session.getStatus() == ProctoringSessionStatus.ENDED
                || session.getStatus() == ProctoringSessionStatus.EXPIRED) {
            throw new ForbiddenException("Proctoring session has already ended or expired");
        }

        Contest contest = contestRepository.findById(session.getContestId())
                .orElseThrow(() -> new ResourceNotFoundException("Contest not found"));

        User student = userRepository.findById(session.getStudentId())
                .orElseThrow(() -> new ResourceNotFoundException("Student not found"));

        return PairingDetailsResponse.builder()
                .sessionId(session.getId())
                .contestId(contest.getId())
                .contestTitle(contest.getTitle())
                .studentId(student.getId())
                .studentUsername(student.getUsername())
                .status(session.getStatus().name())
                .startedAt(session.getStartedAt())
                .build();
    }

    /**
     * Mobile confirms pairing.
     */
    public ProctoringSessionResponse confirmPairing(String token) {
        ProctoringSession session = sessionRepository.findByPairingToken(token)
                .orElseThrow(() -> new ResourceNotFoundException("Invalid pairing token"));

        if (session.getStatus() == ProctoringSessionStatus.ENDED
                || session.getStatus() == ProctoringSessionStatus.EXPIRED) {
            throw new ForbiddenException("Proctoring session has ended or expired");
        }

        session.setStatus(ProctoringSessionStatus.MOBILE_CONNECTED);
        session.setMobileConnectedAt(LocalDateTime.now());
        session = sessionRepository.save(session);

        logEvent(session.getId(), session.getStudentId(), session.getContestId(), "MOBILE_CONNECTED",
                "Mobile successfully paired");
        return mapToResponse(session);
    }

    /**
     * Polls status of session.
     */
    public ProctoringSessionResponse getSessionStatus(Long sessionId, Long studentId) {
        ProctoringSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        if (!session.getStudentId().equals(studentId)) {
            throw new ForbiddenException("Unauthorized session access");
        }

        // Check for mobile disconnection (Active session only)
        if (session.getStatus() == ProctoringSessionStatus.ACTIVE && session.getLastMobilePhotoAt() != null) {
            long secondsSinceLastMobilePhoto = java.time.Duration
                    .between(session.getLastMobilePhotoAt(), LocalDateTime.now()).getSeconds();
            if (secondsSinceLastMobilePhoto > 15) {
                // Check if last event was already mobile disconnect to prevent spam logs
                List<ProctoringEvent> events = eventRepository.findBySessionIdOrderByEventTimeAsc(sessionId);
                boolean alreadyLogged = false;
                if (!events.isEmpty()) {
                    ProctoringEvent lastEvent = events.get(events.size() - 1);
                    if ("MOBILE_DISCONNECTED".equals(lastEvent.getEventType())) {
                        alreadyLogged = true;
                    }
                }
                if (!alreadyLogged) {
                    logEvent(sessionId, studentId, session.getContestId(), "MOBILE_DISCONNECTED",
                            "No mobile photos received in 15 seconds");
                }
            }
        }

        return mapToResponse(session);
    }

    /**
     * Retrieves proctoring event logs for a session.
     */
    public List<ProctoringEvent> getSessionEvents(Long sessionId, Long studentId) {
        ProctoringSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        if (!session.getStudentId().equals(studentId)) {
            throw new ForbiddenException("Unauthorized session access");
        }

        return eventRepository.findBySessionIdOrderByEventTimeAsc(sessionId);
    }

    /**
     * Starts the proctoring active tracking.
     */
    public ProctoringSessionResponse startSession(Long sessionId, Long studentId) {
        ProctoringSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        if (!session.getStudentId().equals(studentId)) {
            throw new ForbiddenException("Unauthorized session access");
        }

        session.setStatus(ProctoringSessionStatus.ACTIVE);
        session.setStartedAt(LocalDateTime.now());
        session = sessionRepository.save(session);

        logEvent(sessionId, studentId, session.getContestId(), "PROCTORING_STARTED",
                "Contest proctoring session is active");
        return mapToResponse(session);
    }

    /**
     * Ends the proctoring session.
     */
    public ProctoringSessionResponse endSession(Long sessionId, Long studentId) {
        ProctoringSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        if (!session.getStudentId().equals(studentId)) {
            throw new ForbiddenException("Unauthorized session access");
        }

        session.setStatus(ProctoringSessionStatus.ENDED);
        session.setEndedAt(LocalDateTime.now());
        // Invalidate pairing token
        session.setPairingToken(UUID.randomUUID().toString() + "-expired");
        session = sessionRepository.save(session);

        logEvent(sessionId, studentId, session.getContestId(), "PROCTORING_STOPPED", "Contest proctoring ended");
        return mapToResponse(session);
    }

    /**
     * Uploads regular contest tracking photo (laptop context).
     */
    public void uploadLaptopPhoto(ProctoringPhotoRequest request, Long studentId) {
        ProctoringSession session = sessionRepository.findById(request.getSessionId())
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        if (!session.getStudentId().equals(studentId)) {
            throw new ForbiddenException("Unauthorized session access");
        }

        if (session.getStatus() != ProctoringSessionStatus.ACTIVE) {
            throw new ForbiddenException("Session is not active");
        }

        savePhotoMetadata(session, DeviceType.LAPTOP, request.getSequenceNumber(), request.getImageBase64(),
                request.getCapturedAt());
        session.setLastLaptopPhotoAt(LocalDateTime.now());
        sessionRepository.save(session);
    }

    /**
     * Uploads regular contest tracking photo (mobile context via token).
     */
    public void uploadMobilePhoto(ProctoringPhotoRequest request) {
        ProctoringSession session = sessionRepository.findByPairingToken(request.getPairingToken())
                .orElseThrow(() -> new ResourceNotFoundException("Invalid session pairing token"));

        if (session.getStatus() != ProctoringSessionStatus.ACTIVE
                && session.getStatus() != ProctoringSessionStatus.MOBILE_CONNECTED) {
            // Allow uploads if connected or active
            throw new ForbiddenException("Session is not active or connected");
        }

        DeviceType devType = request.getDeviceType() != null ? request.getDeviceType() : DeviceType.MOBILE;
        savePhotoMetadata(session, devType, request.getSequenceNumber(), request.getImageBase64(),
                request.getCapturedAt());
        session.setLastMobilePhotoAt(LocalDateTime.now());
        sessionRepository.save(session);
    }

    /**
     * Logs tab switch / fullscreen violation.
     */
    public void logViolation(ViolationRequest request, Long studentId) {
        ProctoringSession session = sessionRepository.findById(request.getSessionId())
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        if (!session.getStudentId().equals(studentId)) {
            throw new ForbiddenException("Unauthorized session access");
        }

        logEvent(session.getId(), studentId, session.getContestId(), request.getEventType(), request.getMetadata());
    }

    /**
     * Ingests voice transcript or audio chunk, logs it, and pushes to Kafka for Ollama DSA analysis.
     */
    public void uploadAudio(AudioMonitoringRequest request, Long studentId) {
        ProctoringSession session = sessionRepository.findById(request.getSessionId())
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        if (!session.getStudentId().equals(studentId)) {
            throw new ForbiddenException("Unauthorized session access");
        }

        // Publish to Kafka for asynchronous Ollama DSA cheating classification
        kafkaProducer.sendAudioEvent(
                session.getId(),
                session.getContestId(),
                studentId,
                request.getTranscript(),
                request.getAudioBase64()
        );
    }

    /**
     * Records liveness challenge completion (Blink / Head Turn).
     */
    public void completeLiveness(LivenessChallengeRequest request, Long studentId) {
        ProctoringSession session = sessionRepository.findById(request.getSessionId())
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        if (!session.getStudentId().equals(studentId)) {
            throw new ForbiddenException("Unauthorized session access");
        }

        String metadata = "Challenge: " + request.getChallengeType()
                + ", Blinks: " + request.getBlinkCount()
                + ", HeadTurn: " + request.getHeadTurnConfirmed();

        logEvent(session.getId(), studentId, session.getContestId(), "LIVENESS_CHALLENGE_PASSED", metadata);

        // Publish to Kafka
        kafkaProducer.sendLivenessEvent(session.getId(), session.getContestId(), studentId,
                request.getChallengeType(), "PASSED");
    }

    // Helper: Saves metadata and files to disk
    private void savePhotoMetadata(ProctoringSession session, DeviceType deviceType, Integer seq, String base64,
            LocalDateTime capturedAt) {
        try {
            String base64Str = base64;
            if (base64Str.contains(",")) {
                base64Str = base64Str.split(",")[1];
            }
            byte[] imageBytes = java.util.Base64.getMimeDecoder().decode(base64Str);

            String path = storageService.saveImage(
                    session.getContestId(),
                    session.getStudentId(),
                    session.getId(),
                    deviceType.name(),
                    seq,
                    base64);

            ProctoringImage image = ProctoringImage.builder()
                    .sessionId(session.getId())
                    .contestId(session.getContestId())
                    .studentId(session.getStudentId())
                    .deviceType(deviceType)
                    .captureType(CaptureType.REGULAR)
                    .sequenceNumber(seq)
                    .capturedAt(capturedAt != null ? capturedAt : LocalDateTime.now())
                    .imagePath(path)
                    .imageData(imageBytes)
                    .uploadStatus("SUCCESS")
                    .build();

            image = imageRepository.save(image);
            System.out.println("[Proctoring Database Log] Saved REGULAR photo (Sequence: " + seq + ") from "
                    + deviceType.name() + ". Session ID: " + session.getId() + ", Student ID: " + session.getStudentId()
                    + ", Size: " + imageBytes.length + " bytes");
            session.setPhotoCount(session.getPhotoCount() + 1);

            // 1. Publish to Kafka topic 'proctor-frames' for asynchronous Python AI worker
            kafkaProducer.sendFrameEvent(
                    image.getId(),
                    session.getId(),
                    session.getContestId(),
                    session.getStudentId(),
                    deviceType,
                    seq,
                    base64Str
            );

            // 2. Also trigger standard async inference fallback
            ProctoringAnalysis analysis = ProctoringAnalysis.builder()
                    .imageId(image.getId())
                    .sessionId(session.getId())
                    .analysisStatus("PENDING")
                    .build();
            analysis = analysisRepository.save(analysis);
            analysisService.analyzeImage(image, analysis.getId());

        } catch (IOException e) {
            throw new RuntimeException("Failed to save photo: " + e.getMessage());
        }
    }

    // Browser/connectivity/forensic events that contribute to the final risk score.
    private static final List<String> MINOR_VIOLATION_EVENTS = List.of(
            "TAB_SWITCH", "EXIT_FULLSCREEN", "COPY_ATTEMPT", "CUT_ATTEMPT", "PASTE_ATTEMPT",
            "SUSPICIOUS_KEY_COMBINATION", "DEVTOOLS_ATTEMPT", "CONTEXT_MENU_BLOCKED",
            "TAB_SWITCH_DURATION", "KEYSTROKE_ANOMALY");

    /**
     * Combines per-image AI risk scores with voice cheating flags (+50 each), code burst pastes (+20 each),
     * keystroke cadence anomalies (+10 each), and browser violations into a single comprehensive risk score.
     */
    private double computeFinalRiskScore(List<ProctoringAnalysis> analyses, List<ProctoringEvent> events) {
        // 1. Sum up all individual image risk scores (so each image with risk score 20, 30, etc. directly adds to total risk score)
        double totalImageRisk = 0.0;
        if (analyses != null) {
            for (ProctoringAnalysis a : analyses) {
                if (a.getRiskScore() != null && a.getRiskScore() > 0) {
                    totalImageRisk += a.getRiskScore();
                }
            }
        }

        // 2. Event penalties: Voice cheating adds +50, Unauthorized hardware adds +50, Code burst paste adds +20, etc.
        double eventPenalty = 0.0;
        if (events != null) {
            for (ProctoringEvent event : events) {
                if ("VOICE_DSA_CHEATING".equals(event.getEventType())) {
                    eventPenalty += 50.0;
                } else if ("UNAUTHORIZED_HARDWARE_DISQUALIFIED".equals(event.getEventType())) {
                    eventPenalty += 50.0;
                } else if ("UNAUTHORIZED_HARDWARE_DETECTED".equals(event.getEventType())) {
                    eventPenalty += 30.0;
                } else if ("CODE_BURST_PASTE".equals(event.getEventType())) {
                    eventPenalty += 20.0;
                } else if ("TAB_SWITCH_DURATION".equals(event.getEventType())) {
                    eventPenalty += 10.0;
                } else if ("KEYSTROKE_ANOMALY".equals(event.getEventType())) {
                    eventPenalty += 10.0;
                } else if (MINOR_VIOLATION_EVENTS.contains(event.getEventType())) {
                    eventPenalty += 5.0;
                } else if ("MOBILE_DISCONNECTED".equals(event.getEventType())) {
                    eventPenalty += 10.0;
                }
            }
        }

        return totalImageRisk + eventPenalty;
    }

    private String aiStatusForRisk(double riskScore) {
        if (riskScore > 50) {
            return "HIGH_RISK";
        }
        if (riskScore >= 20) {
            return "SUSPICIOUS";
        }
        return "CLEAR";
    }

    /**
     * Admin: Retrieves all student proctoring summaries for contest,
     * ranked by composite score (Contest Score + Risk Score + Stage tier).
     */
    @Transactional(readOnly = true)
    public List<AdminProctoringSessionSummary> getContestProctoringSummaries(Long contestId) {
        List<ProctoringSession> sessions = sessionRepository.findByContestId(contestId);
        List<Submission> contestSubmissions = submissionRepository.findByContestId(contestId);
        Contest contest = contestRepository.findById(contestId).orElse(null);
        int scheduledDurationMinutes = (contest != null && contest.getDuration() != null) ? contest.getDuration() : 120;
        
        Map<Long, List<Submission>> submissionsByUser = contestSubmissions.stream()
                .collect(Collectors.groupingBy(Submission::getUserId));

        List<AdminProctoringSessionSummary> summaries = sessions.stream().map(session -> {
            User student = userRepository.findById(session.getStudentId()).orElse(null);
            String username = student != null ? student.getUsername() : "Unknown";

            List<ProctoringEvent> events = eventRepository.findBySessionIdOrderByEventTimeAsc(session.getId());
            long violations = events.stream()
                    .filter(e -> List.of("TAB_SWITCH", "EXIT_FULLSCREEN", "COPY_ATTEMPT", "CUT_ATTEMPT",
                            "PASTE_ATTEMPT", "MOBILE_DISCONNECTED").contains(e.getEventType()))
                    .count();

            List<ProctoringAnalysis> analyses = analysisRepository.findBySessionId(session.getId());
            boolean hasCompletedAnalysis = analyses.stream()
                    .anyMatch(a -> "COMPLETED".equals(a.getAnalysisStatus()));

            // Duration and Photo Quota Computation
            // Interval: 5 seconds per image (Laptop & Mobile) -> 12 images/min each -> 24 images/min total
            int durationMinutes = 0;
            int expectedLaptop = 0;
            int expectedMobile = 0;
            int expectedTotal = 0;
            double coveragePct = 100.0;
            double missingPhotoPenalty = 0.0;

            if (session.getStartedAt() != null) {
                LocalDateTime sessionEnd = session.getEndedAt() != null ? session.getEndedAt() : LocalDateTime.now();
                long elapsedSeconds = Math.max(0, java.time.Duration.between(session.getStartedAt(), sessionEnd).getSeconds());
                long maxContestSeconds = scheduledDurationMinutes * 60L;
                long activeSeconds = Math.min(elapsedSeconds, maxContestSeconds);
                durationMinutes = (int) Math.max(1, Math.round(activeSeconds / 60.0));

                expectedLaptop = (int) (activeSeconds / 5);
                expectedMobile = (int) (activeSeconds / 5);
                expectedTotal = expectedLaptop + expectedMobile;

                int actualPhotos = session.getPhotoCount() != null ? session.getPhotoCount() : 0;
                if (expectedTotal > 0) {
                    coveragePct = Math.min(100.0, Math.max(0.0, ((double) actualPhotos / (double) expectedTotal) * 100.0));
                    coveragePct = Math.round(coveragePct * 10.0) / 10.0;
                    double missingPct = Math.max(0.0, 100.0 - coveragePct);
                    // For every 10% threshold missing, add +100 to risk score
                    int missingTens = (int) Math.floor(missingPct / 10.0);
                    missingPhotoPenalty = missingTens * 100.0;
                }
            }

            double baseRisk = computeFinalRiskScore(analyses, events);
            double rawRiskScore = baseRisk + missingPhotoPenalty;
            double finalRiskScore = Math.round(rawRiskScore * 10.0) / 10.0;
            String aiStatus = hasCompletedAnalysis || !events.isEmpty() || missingPhotoPenalty > 0
                    ? aiStatusForRisk(finalRiskScore)
                    : "PENDING";

            // Contest performance computation
            List<Submission> userSubs = submissionsByUser.getOrDefault(session.getStudentId(), Collections.emptyList());
            Map<Long, Integer> maxScorePerProblem = new HashMap<>();
            Set<Long> solvedProblems = new HashSet<>();
            LocalDateTime lastSubTime = null;

            for (Submission s : userSubs) {
                if (s.getStatus() == SubmissionStatus.ACCEPTED) {
                    solvedProblems.add(s.getProblemId());
                }
                int currentScore = s.getScore() != null ? s.getScore() : 0;
                maxScorePerProblem.put(s.getProblemId(), Math.max(maxScorePerProblem.getOrDefault(s.getProblemId(), 0), currentScore));

                if (s.getCreatedAt() != null) {
                    if (lastSubTime == null || s.getCreatedAt().isAfter(lastSubTime)) {
                        lastSubTime = s.getCreatedAt();
                    }
                }
            }

            int contestScore = maxScorePerProblem.values().stream().mapToInt(Integer::intValue).sum();
            int problemsSolved = solvedProblems.size();
            int submissionCount = userSubs.size();

            // Stage Determination:
            // Stage 1 (VERIFIED): Risk < 20%
            // Stage 2 (UNDER_REVIEW): 20% <= Risk < 50%
            // Stage 3 (HIGH_RISK): Risk >= 50%
            String integrityStage;
            if (finalRiskScore >= 50.0) {
                integrityStage = "HIGH_RISK";
            } else if (finalRiskScore >= 20.0) {
                integrityStage = "UNDER_REVIEW";
            } else {
                integrityStage = "VERIFIED";
            }

            // Effective Score: Contest Score adjusted by Risk Score (Penalty = S * (R / 100))
            double effectiveScore = Math.max(0.0, Math.round(contestScore * (1.0 - (finalRiskScore / 100.0)) * 10.0) / 10.0);

            return AdminProctoringSessionSummary.builder()
                    .sessionId(session.getId())
                    .studentId(session.getStudentId())
                    .studentUsername(username)
                    .status(session.getStatus().name())
                    .photoCount(session.getPhotoCount())
                    .lastLaptopPhotoAt(session.getLastLaptopPhotoAt())
                    .lastMobilePhotoAt(session.getLastMobilePhotoAt())
                    .violationsCount(violations)
                    .aiStatus(aiStatus)
                    .finalRiskScore(finalRiskScore)
                    .contestScore(contestScore)
                    .problemsSolved(problemsSolved)
                    .submissionCount(submissionCount)
                    .lastSubmissionTime(lastSubTime)
                    .effectiveScore(effectiveScore)
                    .integrityStage(integrityStage)
                    .durationMinutes(durationMinutes)
                    .expectedPhotoCount(expectedTotal)
                    .expectedLaptopPhotos(expectedLaptop)
                    .expectedMobilePhotos(expectedMobile)
                    .photoCoveragePercentage(coveragePct)
                    .missingPhotoPenalty(missingPhotoPenalty)
                    .build();
        }).collect(Collectors.toList());

        if (summaries.isEmpty()) {
            return summaries;
        }

        // 1. Calculate traditional Contest Rank (Score desc, Solved desc, LastSubTime asc, Username asc)
        List<AdminProctoringSessionSummary> contestRankSorted = new ArrayList<>(summaries);
        contestRankSorted.sort((a, b) -> {
            int scoreCmp = Integer.compare(b.getContestScore() != null ? b.getContestScore() : 0, 
                                           a.getContestScore() != null ? a.getContestScore() : 0);
            if (scoreCmp != 0) return scoreCmp;

            int solvedCmp = Integer.compare(b.getProblemsSolved() != null ? b.getProblemsSolved() : 0, 
                                            a.getProblemsSolved() != null ? a.getProblemsSolved() : 0);
            if (solvedCmp != 0) return solvedCmp;

            if (a.getLastSubmissionTime() != null && b.getLastSubmissionTime() != null) {
                int timeCmp = a.getLastSubmissionTime().compareTo(b.getLastSubmissionTime());
                if (timeCmp != 0) return timeCmp;
            } else if (a.getLastSubmissionTime() != null) {
                return -1;
            } else if (b.getLastSubmissionTime() != null) {
                return 1;
            }

            return a.getStudentUsername().compareToIgnoreCase(b.getStudentUsername());
        });

        for (int i = 0; i < contestRankSorted.size(); i++) {
            contestRankSorted.get(i).setContestRank(i + 1);
        }

        // Comparator for Composite evaluation
        Comparator<AdminProctoringSessionSummary> compositeComparator = (a, b) -> {
            // Stage precedence: VERIFIED (1) > UNDER_REVIEW (2) > HIGH_RISK (3)
            int stageA = "VERIFIED".equals(a.getIntegrityStage()) ? 1 : ("UNDER_REVIEW".equals(a.getIntegrityStage()) ? 2 : 3);
            int stageB = "VERIFIED".equals(b.getIntegrityStage()) ? 1 : ("UNDER_REVIEW".equals(b.getIntegrityStage()) ? 2 : 3);
            if (stageA != stageB) return Integer.compare(stageA, stageB);

            // Effective Score desc
            int effCmp = Double.compare(b.getEffectiveScore() != null ? b.getEffectiveScore() : 0.0, 
                                        a.getEffectiveScore() != null ? a.getEffectiveScore() : 0.0);
            if (effCmp != 0) return effCmp;

            // Raw Contest Score desc
            int scoreCmp = Integer.compare(b.getContestScore() != null ? b.getContestScore() : 0, 
                                           a.getContestScore() != null ? a.getContestScore() : 0);
            if (scoreCmp != 0) return scoreCmp;

            // Problems Solved desc
            int solvedCmp = Integer.compare(b.getProblemsSolved() != null ? b.getProblemsSolved() : 0, 
                                            a.getProblemsSolved() != null ? a.getProblemsSolved() : 0);
            if (solvedCmp != 0) return solvedCmp;

            // Violations count asc
            int violCmp = Long.compare(a.getViolationsCount() != null ? a.getViolationsCount() : 0, 
                                       b.getViolationsCount() != null ? b.getViolationsCount() : 0);
            if (violCmp != 0) return violCmp;

            // Risk Score asc
            int riskCmp = Double.compare(a.getFinalRiskScore() != null ? a.getFinalRiskScore() : 0.0, 
                                         b.getFinalRiskScore() != null ? b.getFinalRiskScore() : 0.0);
            if (riskCmp != 0) return riskCmp;

            if (a.getLastSubmissionTime() != null && b.getLastSubmissionTime() != null) {
                int timeCmp = a.getLastSubmissionTime().compareTo(b.getLastSubmissionTime());
                if (timeCmp != 0) return timeCmp;
            } else if (a.getLastSubmissionTime() != null) {
                return -1;
            } else if (b.getLastSubmissionTime() != null) {
                return 1;
            }

            return a.getStudentUsername().compareToIgnoreCase(b.getStudentUsername());
        };

        // 2. Calculate Composite Rank
        List<AdminProctoringSessionSummary> compositeRankSorted = new ArrayList<>(summaries);
        compositeRankSorted.sort(compositeComparator);
        for (int i = 0; i < compositeRankSorted.size(); i++) {
            compositeRankSorted.get(i).setCompositeRank(i + 1);
        }

        // 3. Calculate Stage Rank (Rank within specific Stage)
        Map<String, List<AdminProctoringSessionSummary>> byStage = summaries.stream()
                .collect(Collectors.groupingBy(AdminProctoringSessionSummary::getIntegrityStage));

        for (Map.Entry<String, List<AdminProctoringSessionSummary>> entry : byStage.entrySet()) {
            List<AdminProctoringSessionSummary> stageList = entry.getValue();
            stageList.sort(compositeComparator);
            for (int j = 0; j < stageList.size(); j++) {
                stageList.get(j).setStageRank(j + 1);
            }
        }

        // Return sorted by composite rank
        summaries.sort(Comparator.comparing(AdminProctoringSessionSummary::getCompositeRank));
        return summaries;
    }

    /**
     * Admin: Retrieves detail log, images list, and events timeline.
     */
    @Transactional(readOnly = true)
    public AdminProctoringSessionDetail getSessionDetail(Long sessionId) {
        ProctoringSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Session not found"));

        Contest contest = contestRepository.findById(session.getContestId())
                .orElseThrow(() -> new ResourceNotFoundException("Contest not found"));

        User student = userRepository.findById(session.getStudentId())
                .orElseThrow(() -> new ResourceNotFoundException("Student not found"));

        List<ProctoringImage> images = imageRepository.findBySessionIdOrderBySequenceNumberAsc(sessionId).stream()
            .filter(img -> img.getCaptureType() == CaptureType.REGULAR)
            .collect(Collectors.toList());
        List<ProctoringEvent> events = eventRepository.findBySessionIdOrderByEventTimeAsc(sessionId);
        List<ProctoringAnalysis> analyses = analysisRepository.findBySessionId(sessionId);

        java.util.Map<Long, ProctoringAnalysis> analysisMap = analyses.stream()
                .collect(Collectors.toMap(ProctoringAnalysis::getImageId, a -> a, (a1, a2) -> a1));

        int laptopCount = 0;
        int mobileCount = 0;

        List<AdminImageDetail> imgDetails = new java.util.ArrayList<>();
        for (ProctoringImage img : images) {
            if (img.getCaptureType() == CaptureType.REGULAR) {
                if (img.getDeviceType() == DeviceType.LAPTOP) {
                    laptopCount++;
                } else if (img.getDeviceType() == DeviceType.MOBILE || img.getDeviceType() == DeviceType.MOBILE_FRONT || img.getDeviceType() == DeviceType.MOBILE_BACK) {
                    mobileCount++;
                }
            }

            ProctoringAnalysis analysis = analysisMap.get(img.getId());
            AdminImageDetail detail = AdminImageDetail.builder()
                    .id(img.getId())
                    .sequenceNumber(img.getSequenceNumber())
                    .deviceType(img.getDeviceType().name())
                    .capturedAt(img.getCapturedAt())
                    .fileUrl("/api/proctoring/admin/images/" + img.getId() + "/file")
                    .uploadStatus(img.getUploadStatus())
                    .faceDetected(analysis != null ? analysis.getFaceDetected() : null)
                    .multipleFaces(analysis != null ? analysis.getMultipleFaces() : null)
                    .phoneDetected(analysis != null ? analysis.getPhoneDetected() : null)
                    .suspicionScore(analysis != null ? analysis.getSuspicionScore() : null)
                    .riskScore(analysis != null ? analysis.getRiskScore() : null)
                    .hasViolation(analysis != null ? analysis.getHasViolation() : null)
                    .analysisResult(analysis != null ? analysis.getAnalysisResult() : null)
                    .analysisStatus(analysis != null ? analysis.getAnalysisStatus() : "PENDING")
                    .build();
            imgDetails.add(detail);
        }

        // Highest risk first so admins see the most concerning images immediately.
        imgDetails.sort((a, b) -> {
            double scoreA = a.getRiskScore() != null ? a.getRiskScore() : -1.0;
            double scoreB = b.getRiskScore() != null ? b.getRiskScore() : -1.0;
            return Double.compare(scoreB, scoreA);
        });

        // Fetch contest metrics, quota penalties, and ranking for this student
        List<AdminProctoringSessionSummary> contestSummaries = getContestProctoringSummaries(session.getContestId());
        AdminProctoringSessionSummary matchingSummary = contestSummaries.stream()
                .filter(s -> s.getSessionId().equals(sessionId))
                .findFirst()
                .orElse(null);

        double finalRiskScore = matchingSummary != null && matchingSummary.getFinalRiskScore() != null 
                ? matchingSummary.getFinalRiskScore() 
                : Math.round(computeFinalRiskScore(analyses, events) * 10.0) / 10.0;

        Integer contestScore = matchingSummary != null ? matchingSummary.getContestScore() : 0;
        Integer problemsSolved = matchingSummary != null ? matchingSummary.getProblemsSolved() : 0;
        Integer submissionCount = matchingSummary != null ? matchingSummary.getSubmissionCount() : 0;
        LocalDateTime lastSubmissionTime = matchingSummary != null ? matchingSummary.getLastSubmissionTime() : null;
        Double effectiveScore = matchingSummary != null ? matchingSummary.getEffectiveScore() : 0.0;
        Integer contestRank = matchingSummary != null ? matchingSummary.getContestRank() : 1;
        Integer compositeRank = matchingSummary != null ? matchingSummary.getCompositeRank() : 1;
        String integrityStage = matchingSummary != null ? matchingSummary.getIntegrityStage() : "VERIFIED";
        Integer stageRank = matchingSummary != null ? matchingSummary.getStageRank() : 1;
        Integer durationMinutes = matchingSummary != null ? matchingSummary.getDurationMinutes() : 0;
        Integer expectedPhotoCount = matchingSummary != null ? matchingSummary.getExpectedPhotoCount() : 0;
        Integer expectedLaptopPhotos = matchingSummary != null ? matchingSummary.getExpectedLaptopPhotos() : 0;
        Integer expectedMobilePhotos = matchingSummary != null ? matchingSummary.getExpectedMobilePhotos() : 0;
        Double photoCoveragePercentage = matchingSummary != null ? matchingSummary.getPhotoCoveragePercentage() : 100.0;
        Double missingPhotoPenalty = matchingSummary != null ? matchingSummary.getMissingPhotoPenalty() : 0.0;

        if (missingPhotoPenalty != null && missingPhotoPenalty > 0) {
            events.add(0, ProctoringEvent.builder()
                    .sessionId(session.getId())
                    .studentId(session.getStudentId())
                    .contestId(session.getContestId())
                    .eventType("PHOTO_QUOTA_PENALTY")
                    .metadata(String.format("Expected %d photos for %dm test duration (received %d, %.1f%% coverage) -> +%.0f Missing Photo Risk Penalty applied",
                            expectedPhotoCount, durationMinutes, session.getPhotoCount() != null ? session.getPhotoCount() : 0,
                            photoCoveragePercentage, missingPhotoPenalty))
                    .eventTime(session.getEndedAt() != null ? session.getEndedAt() : LocalDateTime.now())
                    .build());
        }

        return AdminProctoringSessionDetail.builder()
                .sessionId(session.getId())
                .contestId(contest.getId())
                .contestTitle(contest.getTitle())
                .studentId(student.getId())
                .studentUsername(student.getUsername())
                .status(session.getStatus().name())
                .startedAt(session.getStartedAt())
                .endedAt(session.getEndedAt())
                .mobileConnectedAt(session.getMobileConnectedAt())
                .photoCount(imgDetails.size())
                .laptopPhotosCount(laptopCount)
                .mobilePhotosCount(mobileCount)
                .finalRiskScore(finalRiskScore)
                .aiStatus(aiStatusForRisk(finalRiskScore))
                .contestScore(contestScore)
                .problemsSolved(problemsSolved)
                .submissionCount(submissionCount)
                .lastSubmissionTime(lastSubmissionTime)
                .effectiveScore(effectiveScore)
                .contestRank(contestRank)
                .compositeRank(compositeRank)
                .integrityStage(integrityStage)
                .stageRank(stageRank)
                .durationMinutes(durationMinutes)
                .expectedPhotoCount(expectedPhotoCount)
                .expectedLaptopPhotos(expectedLaptopPhotos)
                .expectedMobilePhotos(expectedMobilePhotos)
                .photoCoveragePercentage(photoCoveragePercentage)
                .missingPhotoPenalty(missingPhotoPenalty)
                .images(imgDetails)
                .events(events)
                .build();
    }

    @Transactional(readOnly = true)
    public byte[] getProctoringImageFile(Long imageId) {
        ProctoringImage image = imageRepository.findById(imageId)
                .orElseThrow(() -> new ResourceNotFoundException("Image not found"));
        if (image.getImageData() != null) {
            return image.getImageData();
        }
        try {
            return storageService.getImageBytes(image.getImagePath());
        } catch (IOException e) {
            throw new RuntimeException("Failed to read image bytes: " + e.getMessage());
        }
    }

    // Helper: Logs proctoring events
    private void logEvent(Long sessionId, Long studentId, Long contestId, String type, String metadata) {
        ProctoringEvent event = ProctoringEvent.builder()
                .sessionId(sessionId)
                .studentId(studentId)
                .contestId(contestId)
                .eventType(type)
                .eventTime(LocalDateTime.now())
                .metadata(metadata)
                .build();
        eventRepository.save(event);
    }

    // Mapper helper
    private ProctoringSessionResponse mapToResponse(ProctoringSession session) {
        return ProctoringSessionResponse.builder()
                .id(session.getId())
                .contestId(session.getContestId())
                .studentId(session.getStudentId())
                .pairingToken(session.getPairingToken())
                .status(session.getStatus().name())
                .startedAt(session.getStartedAt())
                .endedAt(session.getEndedAt())
                .mobileConnectedAt(session.getMobileConnectedAt())
                .lastLaptopPhotoAt(session.getLastLaptopPhotoAt())
                .lastMobilePhotoAt(session.getLastMobilePhotoAt())
                .photoCount(session.getPhotoCount())
                .build();
    }

    /** Requeues failed or unfinished image analyses for an admin retry. */
    public int retryIncompleteAnalyses(Long sessionId) {
        List<ProctoringAnalysis> analyses = analysisRepository.findBySessionId(sessionId);
        int queued = 0;

        for (ProctoringAnalysis analysis : analyses) {
            if ("COMPLETED".equals(analysis.getAnalysisStatus())) {
                continue;
            }

            ProctoringImage image = imageRepository.findById(analysis.getImageId()).orElse(null);
                if (image == null || image.getCaptureType() != CaptureType.REGULAR
                    || image.getImageData() == null || image.getImageData().length == 0) {
                continue;
            }

            analysis.setAnalysisStatus("PENDING");
            analysis.setAnalyzedAt(null);
            analysis.setRiskScore(null);
            analysis.setHasViolation(null);
            analysis.setAnalysisResult(null);
            analysisRepository.save(analysis);
            analysisService.analyzeImage(image, analysis.getId());
            queued++;
        }

        return queued;
    }
}
