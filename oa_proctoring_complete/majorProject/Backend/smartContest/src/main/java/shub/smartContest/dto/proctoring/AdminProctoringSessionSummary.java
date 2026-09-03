package shub.smartContest.dto.proctoring;

import lombok.*;
import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AdminProctoringSessionSummary {
    private Long sessionId;
    private Long studentId;
    private String studentUsername;
    private String status;
    private Integer photoCount;
    private LocalDateTime lastLaptopPhotoAt;
    private LocalDateTime lastMobilePhotoAt;
    private Long violationsCount;
    private String aiStatus;
    private Double finalRiskScore;
    private Integer contestScore;
    private Integer problemsSolved;
    private Integer submissionCount;
    private LocalDateTime lastSubmissionTime;
    private Double effectiveScore;
    private Integer contestRank;
    private Integer compositeRank;
    private String integrityStage;
    private Integer stageRank;
    private Integer durationMinutes;
    private Integer expectedPhotoCount;
    private Integer expectedLaptopPhotos;
    private Integer expectedMobilePhotos;
    private Double photoCoveragePercentage;
    private Double missingPhotoPenalty;
}

