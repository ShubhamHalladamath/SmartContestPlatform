package shub.smartContest.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import shub.smartContest.entity.AnalyticsSnapshot;
import shub.smartContest.service.AnalyticsService;

import java.util.List;
import java.util.Map;

/**
 * REST controller for analytics chart data.
 * All endpoints are under /api/proctoring/admin/analytics/ which is
 * already secured by SecurityConfig's hasRole("ADMIN") rule.
 */
@RestController
@RequestMapping("/api/proctoring/admin/analytics")
public class AnalyticsController {

    private final AnalyticsService analyticsService;

    public AnalyticsController(AnalyticsService analyticsService) {
        this.analyticsService = analyticsService;
    }

    /**
     * Generate (or refresh) all analytics snapshots for a contest.
     * This pre-processes data from existing proctoring tables.
     */
    @PostMapping("/contest/{contestId}/generate")
    public ResponseEntity<Map<String, Object>> generateContestAnalytics(@PathVariable Long contestId) {
        int count = analyticsService.generateContestAnalytics(contestId);
        return ResponseEntity.ok(Map.of(
                "status", "success",
                "snapshotsGenerated", count,
                "contestId", contestId
        ));
    }

    /**
     * Get all contest-level analytics snapshots (overview charts).
     */
    @GetMapping("/contest/{contestId}")
    public ResponseEntity<List<AnalyticsSnapshot>> getContestAnalytics(@PathVariable Long contestId) {
        return ResponseEntity.ok(analyticsService.getContestSnapshots(contestId));
    }

    /**
     * Get all session-level analytics snapshots (individual student charts).
     */
    @GetMapping("/session/{sessionId}")
    public ResponseEntity<List<AnalyticsSnapshot>> getSessionAnalytics(@PathVariable Long sessionId) {
        return ResponseEntity.ok(analyticsService.getSessionSnapshots(sessionId));
    }
}
