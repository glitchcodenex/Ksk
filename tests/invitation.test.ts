import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTemplateInvitation,
  formatEditionLabel,
  INVITATION_TEMPLATES,
  pickBestTemplateForTonePlatform,
  resolvePlaceholders,
  type InvitationFormValues,
} from '../src/types/invitation.ts';

const baseValues: InvitationFormValues = {
  ceremonyId: 'EDITION-002',
  ceremonyName: 'IDENTITY//ZERO — Edition 002',
  editionNumber: 2,
  programmeYear: 1,
  ceremonyDate: '',
  ceremonyTime: '',
  venue: '',
  registrationDeadline: '',
  registrationLink: '',
  organiserName: '',
  additionalInstructions: '',
  audience: 'New participants',
  tone: 'Formal',
  platform: 'Email',
  recipientLabel: '',
};

describe('ORGANISER//INVITE Templates & Placeholder Safety', () => {
  it('provides all 7 required built-in templates', () => {
    assert.equal(INVITATION_TEMPLATES.length, 7);
    const ids = new Set(INVITATION_TEMPLATES.map((t) => t.id));
    assert.equal(ids.size, 7);
  });

  it('uses explicit [TBD] placeholders instead of inventing missing facts', () => {
    const resolved = resolvePlaceholders(
      'Join {ceremony_name} (Ed {edition_number}, Y{programme_year}) on {ceremony_date} at {ceremony_time} — {venue}. Register by {registration_deadline}: {registration_link}. Host: {organiser_name}.',
      baseValues
    );
    assert.match(resolved, /\[DATE TBD\]/);
    assert.match(resolved, /\[TIME TBD\]/);
    assert.match(resolved, /\[VENUE \/ LINK TBD\]/);
    assert.match(resolved, /\[DEADLINE TBD\]/);
    assert.match(resolved, /\[REGISTRATION LINK TBD\]/);
    assert.match(resolved, /\[ORGANISER NAME\]/);
    assert.match(resolved, /002/);
  });

  it('substitutes real details and recipient name when supplied', () => {
    const resolved = resolvePlaceholders(
      'Dear {recipient_name}, see you on {ceremony_date} at {venue}.',
      {
        ...baseValues,
        recipientLabel: 'Ananya',
        ceremonyDate: '15 May 2027',
        venue: 'Auditorium B',
      }
    );
    assert.equal(resolved, 'Dear Ananya, see you on 15 May 2027 at Auditorium B.');
  });

  it('preserves {recipient_name} token when generating editable template drafts', () => {
    const tpl = INVITATION_TEMPLATES[0];
    const generated = buildTemplateInvitation(tpl, {
      ...baseValues,
      organiserName: 'Committee Lead',
    });
    assert.match(generated.message, /\{recipient_name\}/);
    assert.doesNotMatch(generated.message, /\n{3,}/);
  });

  it('selects appropriate templates for returning participants, LinkedIn, Instagram, and WhatsApp', () => {
    assert.equal(
      pickBestTemplateForTonePlatform('Professional', 'Email', 'Existing participants').id,
      'tpl-07-returning'
    );
    assert.equal(
      pickBestTemplateForTonePlatform('Professional', 'LinkedIn', 'General student audience').id,
      'tpl-05-linkedin'
    );
    assert.equal(
      pickBestTemplateForTonePlatform('Inspirational', 'Instagram', 'General student audience').id,
      'tpl-06-social'
    );
    assert.equal(
      pickBestTemplateForTonePlatform('Short', 'WhatsApp', 'General student audience').id,
      'tpl-04-whatsapp'
    );
  });

  it('formats edition numbers as 3-digit zero-padded strings', () => {
    assert.equal(formatEditionLabel(1), '001');
    assert.equal(formatEditionLabel(16), '016');
  });
});
