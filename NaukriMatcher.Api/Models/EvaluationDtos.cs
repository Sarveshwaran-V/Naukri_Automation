namespace NaukriMatcher.Api.Models;

public record EvaluationRequest(
    JobDescriptionDto JobDescription,
    List<CandidateCardDto> Candidates
);

public record JobDescriptionDto(
    string Title,
    string RawText,
    List<string> MandatorySkills,
    List<string>? PreferredSkills,
    int MaxNoticePeriodDays,
    string? Location = null,
    string? TargetCompany = null
);

public record CandidateCardDto(
    string CandidateId,
    string Designation,
    string TotalExperience,
    List<string> KeySkills,
    string NoticePeriod,
    string Location,
    string AnnualSalary,
    string Snippet,
    string? CurrentCompany = null
);

public record EvaluationResult(
    string CandidateId,
    int MatchPercentage,
    string Recommendation,
    string Reasoning,
    string? LocationMatch = null,
    bool? IsRelevantCompany = null,
    string? CompanyRelevance = null,
    string? CandidateCompany = null
);

public record EvaluationResponse(
    List<EvaluationResult> Evaluations
);

// Detailed Full Profile & Resume Analysis Models
public record ProfileAnalysisRequest(
    JobDescriptionDto JobDescription,
    DetailedCandidateProfileDto Profile
);

public record DetailedCandidateProfileDto(
    string CandidateId,
    string FullName,
    string CurrentDesignation,
    string TotalExperience,
    string NoticePeriod,
    string CurrentLocation,
    string AnnualSalary,
    List<string> KeySkills,
    List<WorkExperienceDto> Experiences,
    string ResumeHeadline,
    string FullProfileRawText
);

public record WorkExperienceDto(
    string Company,
    string Designation,
    string Duration,
    string Description
);

public record ProfileAnalysisResult(
    string CandidateId,
    string CandidateName,
    int OverallSuitabilityScore,
    string Recommendation, // "WORTH GOING FORWARD", "BORDERLINE / INTERVIEW WITH CAUTION", "DO NOT PROCEED"
    string ExecutiveSummary,
    List<TechUsageAudit> TechAudits,
    List<string> Strengths,
    List<string> RedFlags,
    List<InterviewQuestionDto> InterviewQuestions,
    string? NoticePeriodCategory = null,      // "Immediate Joiner" / "Serving Notice Period" / "15 Days Notice Period" / "1 Month Notice Period" / "2 Months Notice Period" / "3 Months Notice Period" / "3 Months and More Notice Period" / "Notice Not Specified"
    string? RelievedDate = null,               // Exact LWD / relieved date extracted from profile
    int?    TotalSwitches = null,              // Count of company switches in employment history
    string? CurrentCompanyHandsOn = null,      // Active daily tech stack at current company
    int?    CompanyRelevancePercentage = null, // e.g. 90 (relevance % based on TargetCompany domain)
    string? CompanyRelevanceReason = null,     // Rationale for domain alignment
    string? TargetCompanyDomain = null,        // e.g. "Semiconductor / Semiconductor Equipment"
    int?    ServingNoticeDaysLeft = null       // Number of days left if candidate is serving notice period
);

public record InterviewQuestionDto(
    string Question,
    string Difficulty, // "Simple" or "Advanced"
    string ExpectedAnswer,
    List<string> ExpectedKeywords
);

public record TechUsageAudit(
    string Technology,
    bool ActuallyUsedInCareer,
    string CareerEvidence,
    string DepthLevel, // "Primary / Production", "Secondary / Ancillary", "Keyword Stuffed / Not Evident"
    bool IsMandatory = false
);

// Smart JD Document Extraction Models
public record ParseJdDocumentRequest(
    string FileName,
    string MimeType,
    string Base64Content,
    string? ProfileHint = null
);

public record ParsedJdResult(
    string JobTitle,
    string TargetLocation,
    string TargetCompany,
    int? MaxNoticePeriodDays,
    string MandatorySkills,
    string PreferredSkills,
    string CleanJobDescription,
    string FilteredOutSummary
);
