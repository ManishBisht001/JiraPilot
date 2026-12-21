export function summarizeSprintProgress(issues = [], issuesComplete = false) {
    const visibleIssues = Array.isArray(issues) ? issues : [];
    const categories = visibleIssues.map((issue) => issue?.fields?.status?.statusCategory?.key);
    const statusDataComplete = categories.every((category) => typeof category === 'string' && category.trim().length > 0);
    const completedCount = statusDataComplete
        ? categories.filter((category) => category === 'done').length
        : null;
    const remainingCount = completedCount == null ? null : visibleIssues.length - completedCount;
    const countsComplete = issuesComplete && statusDataComplete;

    return {
        visibleCount: visibleIssues.length,
        completedCount,
        remainingCount,
        completion: countsComplete && visibleIssues.length
            ? Math.round((completedCount / visibleIssues.length) * 100)
            : null,
        statusDataComplete,
        countsComplete
    };
}
