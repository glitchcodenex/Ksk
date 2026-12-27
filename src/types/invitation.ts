/**
 * IDENTITY//ZERO — ORGANISER//INVITE Domain Types, Templates & Safe Generator
 */

export type InvitationPlatform = 'WhatsApp' | 'Email' | 'LinkedIn' | 'Instagram' | 'General';

export type InvitationAudience =
  | 'New participants'
  | 'Existing participants'
  | 'Selected invitees'
  | 'General student audience';

export type InvitationTone =
  | 'Formal'
  | 'Professional'
  | 'Friendly'
  | 'Inspirational'
  | 'Exclusive'
  | 'Short';

export type InvitationStatus = 'DRAFT' | 'READY' | 'ARCHIVED';

export type InvitationSourceMode = 'ai' | 'template' | 'manual';

export interface InvitationFormValues {
  ceremonyId: string;
  ceremonyName: string;
  editionNumber: number;
  programmeYear: number;
  ceremonyDate: string;
  ceremonyTime: string;
  venue: string;
  registrationDeadline: string;
  registrationLink: string;
  organiserName: string;
  additionalInstructions: string;
  audience: InvitationAudience;
  tone: InvitationTone;
  platform: InvitationPlatform;
  recipientLabel: string;
}

export interface InvitationDoc {
  invitationId: string;
  title: string;
  ceremonyId: string;
  ceremonyName: string;
  editionNumber: number;
  programmeYear: number;
  ceremonyDate: string;
  ceremonyTime: string;
  venue: string;
  registrationDeadline: string;
  registrationLink: string;
  organiserName: string;
  additionalInstructions: string;
  platform: InvitationPlatform;
  audience: InvitationAudience;
  tone: InvitationTone;
  templateId: string;
  subject: string;
  message: string;
  sourceMode: InvitationSourceMode;
  recipientLabel: string;
  status: InvitationStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const INVITATION_PLATFORMS: readonly InvitationPlatform[] = [
  'WhatsApp',
  'Email',
  'LinkedIn',
  'Instagram',
  'General',
] as const;

export const INVITATION_AUDIENCES: readonly InvitationAudience[] = [
  'New participants',
  'Existing participants',
  'Selected invitees',
  'General student audience',
] as const;

export const INVITATION_TONES: readonly InvitationTone[] = [
  'Formal',
  'Professional',
  'Friendly',
  'Inspirational',
  'Exclusive',
  'Short',
] as const;

export const PLATFORM_CHAR_LIMITS: Record<InvitationPlatform, { label: string; recommended: number; hard?: number }> = {
  WhatsApp: { label: 'WhatsApp', recommended: 1000, hard: 4096 },
  Email: { label: 'Email', recommended: 2200 },
  LinkedIn: { label: 'LinkedIn', recommended: 1800, hard: 3000 },
  Instagram: { label: 'Instagram Caption', recommended: 1200, hard: 2200 },
  General: { label: 'General Text', recommended: 1000 },
};

export const DYNAMIC_PLACEHOLDERS = [
  '{recipient_name}',
  '{ceremony_name}',
  '{edition_number}',
  '{programme_year}',
  '{ceremony_date}',
  '{ceremony_time}',
  '{venue}',
  '{registration_link}',
  '{organiser_name}',
] as const;

export interface InvitationTemplate {
  id: string;
  code: string;
  name: string;
  description: string;
  defaultPlatform: InvitationPlatform;
  defaultTone: InvitationTone;
  defaultAudience: InvitationAudience;
  subjectTemplate: string;
  bodyTemplate: string;
}

export const INVITATION_TEMPLATES: readonly InvitationTemplate[] = [
  {
    id: 'tpl-01-official',
    code: 'TEMPLATE 01',
    name: 'Official Invitation',
    description: 'Formal and professional ceremony invitation for institutional or email distribution.',
    defaultPlatform: 'Email',
    defaultTone: 'Formal',
    defaultAudience: 'Selected invitees',
    subjectTemplate: 'Formal Invitation: {ceremony_name} — Edition {edition_number} (Year {programme_year})',
    bodyTemplate: `Dear {recipient_name},

You are formally invited to attend {ceremony_name} — Edition {edition_number} (Programme Year {programme_year}).

IDENTITY//ZERO is an independent, student-led educational initiative exploring cryptographic identity, public-key verification, and consent-based digital trust. Inspired by the discipline of real-world key signing ceremonies, each edition guides participants through generating their own keys, completing proof-of-possession checks, and establishing verifiable identity records.

Ceremony Details
• Edition: Edition {edition_number} (Year {programme_year})
• Date: {ceremony_date}
• Time: {ceremony_time}
• Venue / Access: {venue}
• Registration Deadline: {registration_deadline}
• Registration Link: {registration_link}

{additional_instructions}

To confirm your interest and review programme expectations, please complete your registration via the link above.

Respectfully,
{organiser_name}
IDENTITY//ZERO Organising Committee`,
  },
  {
    id: 'tpl-02-student',
    code: 'TEMPLATE 02',
    name: 'Student Invitation',
    description: 'Friendly, accessible invitation tailored for fellow students joining their first ceremony.',
    defaultPlatform: 'WhatsApp',
    defaultTone: 'Friendly',
    defaultAudience: 'New participants',
    subjectTemplate: 'Join {ceremony_name} (Edition {edition_number})!',
    bodyTemplate: `Hi {recipient_name}!

We're inviting students to join {ceremony_name} — Edition {edition_number} (Year {programme_year})!

If you're curious about how digital identity and cryptography actually work in practice, IDENTITY//ZERO is a hands-on, student-led ceremony where you generate your own cryptographic keys on your device, verify them step by step, and connect with peers who care about security and tech. No prior expert experience needed — we guide you through every stage.

When & Where:
• Date: {ceremony_date}
• Time: {ceremony_time}
• Venue / Link: {venue}
• Register by: {registration_deadline}

Sign up here: {registration_link}

{additional_instructions}

Hope to see you there!
— {organiser_name}
IDENTITY//ZERO`,
  },
  {
    id: 'tpl-03-exclusive',
    code: 'TEMPLATE 03',
    name: 'Exclusive Invitation',
    description: 'Personalised invitation highlighting the significance of joining this edition cohort.',
    defaultPlatform: 'Email',
    defaultTone: 'Exclusive',
    defaultAudience: 'Selected invitees',
    subjectTemplate: 'Personal Invitation: {ceremony_name} · Edition {edition_number}',
    bodyTemplate: `Dear {recipient_name},

We would like to extend a personal invitation for you to participate in Edition {edition_number} of {ceremony_name} (Programme Year {programme_year}).

Each quarterly edition brings together a focused cohort of students committed to understanding trust infrastructure firsthand — generating device-bound keys, completing verifiable proofs of possession, and contributing to a four-year continuity record spanning 16 editions. Because cohort seats are intentionally kept small to preserve the integrity of each session, we are reaching out directly to individuals we believe will bring thoughtful energy to the room.

Session Details
• Edition: Edition {edition_number} (Year {programme_year})
• Date: {ceremony_date}
• Time: {ceremony_time}
• Venue / Meeting Link: {venue}
• Please Respond By: {registration_deadline}

Confirm & Register: {registration_link}

{additional_instructions}

Warm regards,
{organiser_name}
IDENTITY//ZERO Organising Committee`,
  },
  {
    id: 'tpl-04-whatsapp',
    code: 'TEMPLATE 04',
    name: 'WhatsApp Invitation',
    description: 'Short, engaging, and easy-to-forward message for student group chats.',
    defaultPlatform: 'WhatsApp',
    defaultTone: 'Short',
    defaultAudience: 'General student audience',
    subjectTemplate: '{ceremony_name} — Edition {edition_number}',
    bodyTemplate: `Hey {recipient_name} — registrations are open for *{ceremony_name} (Edition {edition_number} · Year {programme_year})*!

A hands-on, student-led cryptographic identity ceremony where you establish your own digital keys, verify identity, and connect with peers.

Date: {ceremony_date}
Time: {ceremony_time}
Venue: {venue}
Deadline: {registration_deadline}

Register here: {registration_link}
{additional_instructions}

— {organiser_name}`,
  },
  {
    id: 'tpl-05-linkedin',
    code: 'TEMPLATE 05',
    name: 'LinkedIn Announcement',
    description: 'Professional public announcement suited for LinkedIn feeds and academic networks.',
    defaultPlatform: 'LinkedIn',
    defaultTone: 'Professional',
    defaultAudience: 'General student audience',
    subjectTemplate: 'Announcing {ceremony_name} — Edition {edition_number}',
    bodyTemplate: `Announcing {ceremony_name} — Edition {edition_number} (Programme Year {programme_year}).

IDENTITY//ZERO is an independent, student-led educational programme focused on practical digital identity, cryptographic key stewardship, and verifiable trust. Rather than treating public-key infrastructure as abstract theory, participants actively walk through key generation, proof-of-possession verification, and consent-based identity exchange.

Upcoming Session Details:
• Edition: Edition {edition_number} (Year {programme_year})
• Date: {ceremony_date}
• Time: {ceremony_time}
• Venue / Access: {venue}
• Registration Deadline: {registration_deadline}

{additional_instructions}

Students interested in participating can learn more and register here:
{registration_link}

Note: IDENTITY//ZERO is an independent student educational initiative and is not affiliated with ICANN, IANA, or the DNS root-zone Key Signing Ceremony.

Shared by {organiser_name}
#DigitalIdentity #Cryptography #Cybersecurity #StudentTech #PKI`,
  },
  {
    id: 'tpl-06-social',
    code: 'TEMPLATE 06',
    name: 'Social Media Caption',
    description: 'Engaging caption formatted for Instagram and community announcements.',
    defaultPlatform: 'Instagram',
    defaultTone: 'Inspirational',
    defaultAudience: 'General student audience',
    subjectTemplate: '{ceremony_name} · Edition {edition_number}',
    bodyTemplate: `Your identity. Your keys. Your legacy.

{ceremony_name} — Edition {edition_number} (Year {programme_year}) is coming up.

Step into a student-led cryptographic identity ceremony where you learn how digital trust works by building and verifying it yourself — from on-device keys to verifiable identity exchange.

Date: {ceremony_date}
Time: {ceremony_time}
Venue: {venue}
Register by: {registration_deadline}

{additional_instructions}

Link to register: {registration_link}

Hosted by {organiser_name} · IDENTITY//ZERO
#IdentityZero #Cryptography #CyberSecurity #StudentCommunity #DigitalTrust`,
  },
  {
    id: 'tpl-07-returning',
    code: 'TEMPLATE 07',
    name: 'Returning Participant',
    description: 'Welcomes prior-edition participants back to mentor newcomers and continue their record.',
    defaultPlatform: 'Email',
    defaultTone: 'Professional',
    defaultAudience: 'Existing participants',
    subjectTemplate: 'Welcome Back: {ceremony_name} — Edition {edition_number} (Year {programme_year})',
    bodyTemplate: `Hello {recipient_name},

As a returning member of the IDENTITY//ZERO community, we are pleased to invite you back for Edition {edition_number} of {ceremony_name} (Programme Year {programme_year}).

Across 16 quarterly editions spanning four years, your persistent participant identity continues uninterrupted. Returning participants help strengthen the continuity of the programme — welcoming new students, observing key-verification workflows, and expanding their verified peer network.

Edition {edition_number} Details
• Date: {ceremony_date}
• Time: {ceremony_time}
• Venue / Meeting Link: {venue}
• Registration Deadline: {registration_deadline}
• Registration Link: {registration_link}

{additional_instructions}

Let us know you plan to join so we can reserve your spot for Edition {edition_number}.

Best regards,
{organiser_name}
IDENTITY//ZERO Organising Committee`,
  },
] as const;

export function formatEditionLabel(editionNumber: number): string {
  return String(editionNumber).padStart(3, '0');
}

/**
 * Replaces dynamic placeholders with actual values OR clearly marked [TBD] placeholders.
 * Never fabricates missing dates, venues, deadlines, or links.
 */
export function resolvePlaceholders(
  text: string,
  values: Partial<InvitationFormValues>,
  opts?: { keepRecipientToken?: boolean }
): string {
  const map: Record<string, string> = {
    '{recipient_name}': opts?.keepRecipientToken
      ? '{recipient_name}'
      : values.recipientLabel?.trim() || '{recipient_name}',
    '{ceremony_name}': values.ceremonyName?.trim() || 'IDENTITY//ZERO Ceremony',
    '{edition_number}': values.editionNumber ? formatEditionLabel(values.editionNumber) : '[EDITION TBD]',
    '{programme_year}': values.programmeYear ? String(values.programmeYear) : '[YEAR TBD]',
    '{ceremony_date}': values.ceremonyDate?.trim() || '[DATE TBD]',
    '{ceremony_time}': values.ceremonyTime?.trim() || '[TIME TBD]',
    '{venue}': values.venue?.trim() || '[VENUE / LINK TBD]',
    '{registration_deadline}': values.registrationDeadline?.trim() || '[DEADLINE TBD]',
    '{registration_link}': values.registrationLink?.trim() || '[REGISTRATION LINK TBD]',
    '{organiser_name}': values.organiserName?.trim() || '[ORGANISER NAME]',
    '{additional_instructions}': values.additionalInstructions?.trim() || '',
  };

  let out = text;
  for (const [token, val] of Object.entries(map)) {
    out = out.split(token).join(val);
  }
  // Collapse triple blank lines left when optional additional_instructions is empty
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Genuine deterministic template generator used directly when selecting a template
 * or when no server AI key is configured. Preserves placeholders clearly.
 */
export function buildTemplateInvitation(
  template: InvitationTemplate,
  values: InvitationFormValues
): { subject: string; message: string } {
  const subject = resolvePlaceholders(template.subjectTemplate, values, { keepRecipientToken: true });
  // Keep raw {recipient_name} in saved draft so organisers can reuse/preview per invitee
  const message = template.bodyTemplate
    .replace(/\{additional_instructions\}/g, values.additionalInstructions.trim())
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { subject, message };
}

export function pickBestTemplateForTonePlatform(
  tone: InvitationTone,
  platform: InvitationPlatform,
  audience: InvitationAudience
): InvitationTemplate {
  if (audience === 'Existing participants') {
    return INVITATION_TEMPLATES.find((t) => t.id === 'tpl-07-returning')!;
  }
  if (platform === 'LinkedIn') {
    return INVITATION_TEMPLATES.find((t) => t.id === 'tpl-05-linkedin')!;
  }
  if (platform === 'Instagram') {
    return INVITATION_TEMPLATES.find((t) => t.id === 'tpl-06-social')!;
  }
  if (platform === 'WhatsApp' || tone === 'Short') {
    return INVITATION_TEMPLATES.find((t) => t.id === 'tpl-04-whatsapp')!;
  }
  if (tone === 'Exclusive') {
    return INVITATION_TEMPLATES.find((t) => t.id === 'tpl-03-exclusive')!;
  }
  if (tone === 'Friendly') {
    return INVITATION_TEMPLATES.find((t) => t.id === 'tpl-02-student')!;
  }
  return INVITATION_TEMPLATES.find((t) => t.id === 'tpl-01-official')!;
}
