package shub.smartContest.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "analytics_snapshots", indexes = {
    @Index(name = "idx_snap_contest", columnList = "contest_id"),
    @Index(name = "idx_snap_session", columnList = "session_id"),
    @Index(name = "idx_snap_contest_type", columnList = "contest_id, snapshot_type")
})
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AnalyticsSnapshot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "contest_id", nullable = false)
    private Long contestId;

    @Column(name = "session_id")
    private Long sessionId;

    @Column(name = "student_id")
    private Long studentId;

    @Column(name = "snapshot_type", nullable = false, length = 64)
    private String snapshotType;

    @Lob
    @Column(name = "snapshot_data", columnDefinition = "LONGTEXT", nullable = false)
    private String snapshotData;

    @Column(name = "generated_at", nullable = false)
    private LocalDateTime generatedAt;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
        if (this.generatedAt == null) {
            this.generatedAt = LocalDateTime.now();
        }
    }
}
