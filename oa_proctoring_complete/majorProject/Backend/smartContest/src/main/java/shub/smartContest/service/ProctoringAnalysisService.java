package shub.smartContest.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import shub.smartContest.entity.DeviceType;
import shub.smartContest.entity.ProctoringAnalysis;
import shub.smartContest.entity.ProctoringEvent;
import shub.smartContest.entity.ProctoringImage;
import shub.smartContest.entity.ProctoringSession;
import shub.smartContest.repository.ProctoringAnalysisRepository;
import shub.smartContest.repository.ProctoringEventRepository;
import shub.smartContest.repository.ProctoringSessionRepository;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Runs each captured proctoring image through the Python AI service and turns
 * its response into a risk score / violation flag stored on ProctoringAnalysis.
 */
@Service
public class ProctoringAnalysisService {

    private final ProctoringAiClient aiClient;
    private final ProctoringAnalysisRepository analysisRepository;
    private final ProctoringSessionRepository sessionRepository;
    private final ProctoringEventRepository eventRepository;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public ProctoringAnalysisService(
            ProctoringAiClient aiClient,
            ProctoringAnalysisRepository analysisRepository,
            ProctoringSessionRepository sessionRepository,
            ProctoringEventRepository eventRepository) {
        this.aiClient = aiClient;
        this.analysisRepository = analysisRepository;
        this.sessionRepository = sessionRepository;
        this.eventRepository = eventRepository;
    }

    /**
     * Tries to enroll a reference face embedding for the session using the given
     * image. Returns true on success. Never throws - enrollment is best-effort.
     */
    public boolean tryEnroll(String sessionId, byte[] imageBytes) {
        try {
            JsonNode response = aiClient.enroll(sessionId, imageBytes);
            return response != null && response.path("ok").asBoolean(false);
        } catch (Exception exc) {
            System.out.println("[Proctoring AI] Enrollment failed for session " + sessionId + ": " + exc.getMessage());
            return false;
        }
    }

    /**
     * Sends the image to the AI service and records the result. Runs on a
     * background thread so the upload request is never blocked by inference.
     */
    @Async("proctoringAnalysisExecutor")
    public void analyzeImage(ProctoringImage image, Long analysisId) {
        RiskResult result = null;
        String status;
        String failureReason = null;

        try {
            String frameField = frameFieldFor(image.getDeviceType());
            JsonNode response = aiClient.tick(
                    image.getSessionId().toString(),
                    "img-" + image.getId(),
                    frameField,
                    image.getImageData());
            result = computeRisk(image.getDeviceType(), response);
            status = "COMPLETED";
        } catch (Exception exc) {
            status = "FAILED";
            failureReason = exc.getClass().getSimpleName() + ": " + exc.getMessage();
            System.out.println("[Proctoring AI] Analysis failed for image " + image.getId() + ": " + failureReason);
        }

        ProctoringAnalysis analysis = analysisRepository.findById(analysisId).orElse(null);
        if (analysis == null) {
            return;
        }

        analysis.setAnalysisStatus(status);
        analysis.setAnalyzedAt(LocalDateTime.now());

        if (result != null) {
            analysis.setRiskScore(result.riskScore);
            analysis.setHasViolation(result.hasViolation);
            analysis.setFaceDetected(result.faceDetected);
            analysis.setMultipleFaces(result.multipleFaces);
            analysis.setPhoneDetected(result.phoneDetected);
            analysis.setSuspicionScore(result.riskScore / 100.0);
            analysis.setAnalysisResult(result.resultJson);

            // If violations detected, record AI_VIOLATION_FLAGGED event so user receives real-time toast alert
            if (result.hasViolation && result.violations != null && !result.violations.isEmpty()) {
                try {
                    ProctoringSession session = sessionRepository.findById(image.getSessionId()).orElse(null);
                    if (session != null) {
                        ProctoringEvent event = ProctoringEvent.builder()
                                .sessionId(session.getId())
                                .studentId(session.getStudentId())
                                .contestId(session.getContestId())
                                .eventType("AI_VIOLATION_FLAGGED")
                                .eventTime(LocalDateTime.now())
                                .metadata("[" + image.getDeviceType() + "] " + String.join("; ", result.violations))
                                .build();
                        eventRepository.save(event);
                    }
                } catch (Exception e) {
                    System.out.println("[Proctoring AI] Failed to log violation event: " + e.getMessage());
                }
            }
        } else {
            analysis.setAnalysisResult("{\"error\":\"" + escapeJson(failureReason) + "\"}");
        }

        analysisRepository.save(analysis);
    }

    private String escapeJson(String value) {
        if (value == null) {
            return "Unknown analysis failure";
        }
        return value.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "\\r");
    }

    private String frameFieldFor(DeviceType deviceType) {
        if (deviceType == DeviceType.LAPTOP) {
            return "laptop_frame";
        }
        if (deviceType == DeviceType.MOBILE_FRONT) {
            return "phone_selfie_frame";
        }
        // MOBILE, MOBILE_BACK: the "room" view from the phone's back camera.
        return "phone_frame";
    }

    private RiskResult computeRisk(DeviceType deviceType, JsonNode tickResponse) {
        if (deviceType == DeviceType.LAPTOP) {
            return computeLaptopRisk(tickResponse.path("laptop"));
        }
        if (deviceType == DeviceType.MOBILE_FRONT) {
            return computeSelfieRisk(tickResponse.path("phone_selfie"));
        }
        return computeRoomRisk(tickResponse.path("phone"));
    }

    private RiskResult computeLaptopRisk(JsonNode laptop) {
        double risk = 0;
        List<String> violations = new ArrayList<>();
        Boolean faceDetected = null;
        Boolean multipleFaces = null;
        Boolean phoneDetected = null;

        JsonNode faceCount = laptop.path("face_count");
        if (isOk(faceCount)) {
            int count = faceCount.path("face_count").asInt(-1);
            faceDetected = count > 0;
            multipleFaces = count > 1;
            if (count == 0) {
                risk += 40;
                violations.add("No face detected in laptop camera");
            } else if (count > 1) {
                risk += 50;
                violations.add("Multiple faces detected in laptop camera (" + count + ")");
            }
        }

        JsonNode faceMatch = laptop.path("face_match");
        if (isOk(faceMatch) && !faceMatch.path("matched").asBoolean(true)) {
            risk += 60;
            double similarity = faceMatch.path("similarity").asDouble(0.0);
            violations.add(String.format("Face does not match enrolled candidate (similarity %.2f)", similarity));
        }

        JsonNode deviceDetection = laptop.path("device_detection");
        if (isOk(deviceDetection)) {
            phoneDetected = deviceDetection.path("cell_phone_count").asInt(0) > 0;
            if (deviceDetection.path("electronics_violation").asBoolean(false)) {
                risk += 50;
                violations.add("Electronic device visible in laptop camera");
            }
        }

        JsonNode headPosition = laptop.path("head_position");
        if (isOk(headPosition) && headPosition.path("looking_away").asBoolean(false)) {
            risk += 15;
            violations.add("Candidate looking away from the screen");
        } else if (Boolean.TRUE.equals(faceDetected) && "invalid_face_count".equals(headPosition.path("status").asText(""))) {
            risk += 15;
            violations.add("Candidate looking away from the screen (head turned away)");
        }

        JsonNode liveness = laptop.path("liveness");
        if (liveness.path("current_frame").path("static_photo_spoof").asBoolean(false)) {
            risk += 60;
            violations.add("Static photo spoof detected (zero micro-movement across consecutive frames)");
        }

        return build(risk, violations, faceDetected, multipleFaces, phoneDetected, laptop);
    }

    private RiskResult computeRoomRisk(JsonNode phone) {
        double risk = 0;
        List<String> violations = new ArrayList<>();
        Boolean faceDetected = null;
        Boolean multipleFaces = null;
        Boolean phoneDetected = null;

        JsonNode occupantCount = phone.path("occupant_count");
        if (isOk(occupantCount)) {
            int count = occupantCount.path("occupant_count").asInt(-1);
            faceDetected = count > 0;
            multipleFaces = count > 1;
            if (count == 0) {
                risk += 20;
                violations.add("No one visible in the room camera");
            } else if (count > 1) {
                risk += 50;
                violations.add("Multiple people detected in the room (" + count + ")");
            }
        }

        JsonNode deviceDetection = phone.path("device_detection");
        if (isOk(deviceDetection)) {
            phoneDetected = deviceDetection.path("extra_phone_detected").asBoolean(false);
            if (Boolean.TRUE.equals(phoneDetected)) {
                risk += 40;
                violations.add("An extra phone was detected in the room");
            }
            if (deviceDetection.path("multiple_laptops").asBoolean(false)) {
                risk += 30;
                violations.add("Multiple laptops detected in the room");
            }
        }

        JsonNode posture = phone.path("posture");
        if (isOk(posture) && "standing".equals(textOrNull(posture, "posture"))) {
            risk += 10;
            violations.add("Candidate appears to be standing/moving in the room");
        }

        return build(risk, violations, faceDetected, multipleFaces, phoneDetected, phone);
    }

    private RiskResult computeSelfieRisk(JsonNode selfie) {
        double risk = 0;
        List<String> violations = new ArrayList<>();
        Boolean faceDetected = null;
        Boolean multipleFaces = null;

        if (isOk(selfie)) {
            int count = selfie.path("face_count").asInt(-1);
            faceDetected = count > 0;
            multipleFaces = count > 1;
            if (count > 0) {
                risk += 60;
                violations.add("Person detected in phone selfie check (" + count + ")");
            }
        }

        return build(risk, violations, faceDetected, multipleFaces, null, selfie);
    }

    private RiskResult build(double risk, List<String> violations, Boolean faceDetected, Boolean multipleFaces,
            Boolean phoneDetected, JsonNode raw) {
        Map<String, Object> resultMap = new LinkedHashMap<>();
        resultMap.put("riskScore", risk);
        resultMap.put("violations", violations);
        resultMap.put("raw", raw);

        String json;
        try {
            json = objectMapper.writeValueAsString(resultMap);
        } catch (Exception exc) {
            json = "{}";
        }

        RiskResult result = new RiskResult();
        result.riskScore = risk;
        result.hasViolation = risk > 0;
        result.faceDetected = faceDetected;
        result.multipleFaces = multipleFaces;
        result.phoneDetected = phoneDetected;
        result.violations = violations;
        result.resultJson = json;
        return result;
    }

    private boolean isOk(JsonNode node) {
        return "ok".equals(textOrNull(node, "status"));
    }

    private String textOrNull(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return (value.isMissingNode() || value.isNull()) ? null : value.asText();
    }

    private static class RiskResult {
        double riskScore;
        boolean hasViolation;
        Boolean faceDetected;
        Boolean multipleFaces;
        Boolean phoneDetected;
        List<String> violations;
        String resultJson;
    }
}
