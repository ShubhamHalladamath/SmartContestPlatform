package shub.smartContest.dto.proctoring;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class LivenessChallengeRequest {
    private Long sessionId;
    private String challengeType; // BLINK, HEAD_TURN
    private Integer blinkCount;
    private Boolean headTurnConfirmed;
    private String imageBase64;
}
