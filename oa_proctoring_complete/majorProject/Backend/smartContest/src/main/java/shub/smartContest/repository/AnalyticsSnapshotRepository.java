package shub.smartContest.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import shub.smartContest.entity.AnalyticsSnapshot;
import java.util.List;

public interface AnalyticsSnapshotRepository extends JpaRepository<AnalyticsSnapshot, Long> {
    List<AnalyticsSnapshot> findByContestIdAndSnapshotType(Long contestId, String snapshotType);
    List<AnalyticsSnapshot> findBySessionIdAndSnapshotType(Long sessionId, String snapshotType);
    List<AnalyticsSnapshot> findByContestId(Long contestId);
    List<AnalyticsSnapshot> findBySessionId(Long sessionId);
    void deleteByContestId(Long contestId);
    void deleteBySessionId(Long sessionId);
}
