package shub.smartContest.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;
import shub.smartContest.entity.DeviceType;

import java.util.HashMap;
import java.util.Map;

@Service
public class ProctoringKafkaProducer {

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public ProctoringKafkaProducer(KafkaTemplate<String, String> kafkaTemplate) {
        this.kafkaTemplate = kafkaTemplate;
    }

    public void sendFrameEvent(Long imageId, Long sessionId, Long contestId, Long studentId,
                               DeviceType deviceType, Integer sequenceNumber, String base64Image) {
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("imageId", imageId);
            payload.put("sessionId", sessionId);
            payload.put("contestId", contestId);
            payload.put("studentId", studentId);
            payload.put("deviceType", deviceType != null ? deviceType.name() : "LAPTOP");
            payload.put("sequenceNumber", sequenceNumber);
            payload.put("imageBase64", base64Image);

            String json = objectMapper.writeValueAsString(payload);
            kafkaTemplate.send("proctor-frames", String.valueOf(sessionId), json);
        } catch (Exception exc) {
            System.err.println("[Kafka Producer] Failed to send frame event: " + exc.getMessage());
        }
    }

    public void sendAudioEvent(Long sessionId, Long contestId, Long studentId,
                               String transcript, String audioBase64) {
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("sessionId", sessionId);
            payload.put("contestId", contestId);
            payload.put("studentId", studentId);
            payload.put("transcript", transcript);
            payload.put("audioBase64", audioBase64);

            String json = objectMapper.writeValueAsString(payload);
            kafkaTemplate.send("proctor-audio", String.valueOf(sessionId), json);
        } catch (Exception exc) {
            System.err.println("[Kafka Producer] Failed to send audio event: " + exc.getMessage());
        }
    }

    public void sendLivenessEvent(Long sessionId, Long contestId, Long studentId,
                                  String challengeType, String status) {
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("sessionId", sessionId);
            payload.put("contestId", contestId);
            payload.put("studentId", studentId);
            payload.put("challengeType", challengeType);
            payload.put("status", status);

            String json = objectMapper.writeValueAsString(payload);
            kafkaTemplate.send("proctor-liveness", String.valueOf(sessionId), json);
        } catch (Exception exc) {
            System.err.println("[Kafka Producer] Failed to send liveness event: " + exc.getMessage());
        }
    }
}
