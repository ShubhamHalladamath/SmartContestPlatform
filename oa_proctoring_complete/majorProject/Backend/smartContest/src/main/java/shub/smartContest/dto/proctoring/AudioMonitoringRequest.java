package shub.smartContest.dto.proctoring;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AudioMonitoringRequest {
    private Long sessionId;
    private String transcript;
    private String audioBase64;
}
