package shub.smartContest.dto.proctoring;

import com.fasterxml.jackson.annotation.JsonAlias;
import lombok.*;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ViolationRequest {
    private Long sessionId;

    @JsonAlias({"violationType", "type"})
    private String eventType;

    @JsonAlias({"details", "reason"})
    private String metadata;
}
