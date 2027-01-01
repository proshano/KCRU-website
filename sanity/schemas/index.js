import researcher from './researcher'
import newsPost from './newsPost'
import siteSettings from './siteSettings'
import staffSettings from './staffSettings'
import capabilities from './capabilities'
import trialSummary from './trialSummary'
import therapeuticArea from './therapeuticArea'
import referralInfo from './referralInfo'
import traineeOpportunity from './traineeOpportunity'
import alumnus from './alumnus'
import site from './site'
import pubmedCache from './pubmedCache'
import pubmedClassification from './pubmedClassification'
import classificationEvalRun from './classificationEvalRun'
import publicationAttributionReview from './publicationAttributionReview'
import pageContent from './pageContent'
import contactRouting from './contactRouting'
import contactLocation from './contactLocation'
import contactSubmission from './contactSubmission'
import updateSubscriber from './updateSubscriber'
import researchDigestIssue from './researchDigestIssue'
import researchDigestPaper from './researchDigestPaper'
import researchOpportunity from './researchOpportunity'
import socialPost from './socialPost'
import socialPostingPrompt from './socialPostingPrompt'
import studyReferral from './studyReferral'
import studySubmission from './studySubmission'
import studyApprovalSession from './studyApprovalSession'
import studyUpdateAdminSession from './studyUpdateAdminSession'
import studyCoordinatorSession from './studyCoordinatorSession'
import studyDraft from './studyDraft'
import adminSession from './adminSession'
import adminCredential from './adminCredential'

export const schemaTypes = [
  // Singletons (one instance)
  siteSettings,
  staffSettings,
  capabilities,
  referralInfo,
  pubmedCache,
  pubmedClassification,
  publicationAttributionReview,
  pageContent,
  contactRouting,
  contactLocation,
  socialPostingPrompt,

  // Collections
  researcher,
  newsPost,
  trialSummary,
  therapeuticArea,
  traineeOpportunity,
  alumnus,
  site,
  contactSubmission,
  updateSubscriber,
  researchDigestIssue,
  researchDigestPaper,
  researchOpportunity,
  socialPost,
  studyReferral,
  studySubmission,
  studyApprovalSession,
  studyUpdateAdminSession,
  studyCoordinatorSession,
  studyDraft,
  adminSession,
  adminCredential,
  classificationEvalRun
]
