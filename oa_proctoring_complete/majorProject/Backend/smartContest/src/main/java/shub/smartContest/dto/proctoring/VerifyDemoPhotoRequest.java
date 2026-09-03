package shub.smartContest.dto.proctoring;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class VerifyDemoPhotoRequest {
    private Long sessionId;
    private String image; // base64 data URL
}
