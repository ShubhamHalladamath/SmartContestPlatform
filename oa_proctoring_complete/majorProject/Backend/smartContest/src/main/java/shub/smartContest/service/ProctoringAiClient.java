package shub.smartContest.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.client.WebClient;

import java.time.Duration;

/**
 * Talks to the Python proctoring AI service (oa_proctoring_complete/app),
 * reusing its existing /api/v1/enroll and /api/v1/tick endpoints.
 */
@Service
public class ProctoringAiClient {

    private static final Duration TIMEOUT = Duration.ofSeconds(60);

    private final WebClient webClient;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public ProctoringAiClient(@Qualifier("proctoringAiWebClient") WebClient webClient) {
        this.webClient = webClient;
    }

    private ByteArrayResource asResource(byte[] bytes, String filename) {
        return new ByteArrayResource(bytes) {
            @Override
            public String getFilename() {
                return filename;
            }
        };
    }

    /** Calls /api/v1/enroll to store a reference face embedding for this session. */
    public JsonNode enroll(String sessionId, byte[] imageBytes) {
        MultipartBodyBuilder builder = new MultipartBodyBuilder();
        builder.part("session_id", sessionId);
        builder.part("image_file", asResource(imageBytes, "enroll.jpg"))
                .contentType(MediaType.IMAGE_JPEG);

        return webClient.post()
                .uri("/api/v1/enroll")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(BodyInserters.fromMultipartData(builder.build()))
                .retrieve()
                .bodyToMono(String.class)
                .map(this::parseResponse)
                .timeout(TIMEOUT)
                .block();
    }

    /**
     * Calls /api/v1/tick with a single frame populated.
     * frameField must be one of: laptop_frame, phone_frame, phone_selfie_frame.
     */
    public JsonNode tick(String sessionId, String tickId, String frameField, byte[] imageBytes) {
        MultipartBodyBuilder builder = new MultipartBodyBuilder();
        builder.part("session_id", sessionId);
        builder.part("tick_id", tickId);
        builder.part(frameField, asResource(imageBytes, "frame.jpg"))
                .contentType(MediaType.IMAGE_JPEG);

        return webClient.post()
                .uri("/api/v1/tick")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(BodyInserters.fromMultipartData(builder.build()))
                .retrieve()
                .bodyToMono(String.class)
                .map(this::parseResponse)
                .timeout(TIMEOUT)
                .block();
    }

    /**
     * Calls /api/v1/verify-face to verify that exactly one person is present in the demo photo.
     */
    public JsonNode verifySingleFace(byte[] imageBytes) {
        MultipartBodyBuilder builder = new MultipartBodyBuilder();
        builder.part("image_file", asResource(imageBytes, "verify.jpg"))
                .contentType(MediaType.IMAGE_JPEG);

        return webClient.post()
                .uri("/api/v1/verify-face")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(BodyInserters.fromMultipartData(builder.build()))
                .retrieve()
                .bodyToMono(String.class)
                .map(this::parseResponse)
                .timeout(TIMEOUT)
                .block();
    }

    private JsonNode parseResponse(String responseBody) {
        try {
            return objectMapper.readTree(responseBody);
        } catch (Exception exc) {
            throw new IllegalStateException("Invalid JSON response from proctoring AI", exc);
        }
    }
}
