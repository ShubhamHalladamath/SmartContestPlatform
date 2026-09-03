package shub.smartContest.dto.proctoring;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class VerifyDemoPhotoResponse {
    private boolean valid;
    private Integer faceCount;
    private String message;
}
