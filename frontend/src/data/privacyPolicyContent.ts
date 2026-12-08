import policy from './privacyPolicyContent.json';

export type PrivacyPolicySubsection = {
  title: string;
  bullets: string[];
};

export type PrivacyPolicySection = {
  number: number;
  title: string;
  paragraphs?: string[];
  bullets?: string[];
  subsections?: PrivacyPolicySubsection[];
};

export const PRIVACY_POLICY_LAST_UPDATED = policy.lastUpdated;
export const PRIVACY_POLICY_INTRO = policy.intro;
export const PRIVACY_POLICY_SECTIONS = policy.sections as PrivacyPolicySection[];
export const PRIVACY_POLICY_CONTACT = policy.contact;
