import {
  type Attachment,
  settleAttachments,
  useUnsentAttachments,
} from './attachments';
import { type DraftId, settleDraft, useOutgoingDraft } from './drafts';
import { settleSkill, useUnsentSkill } from './skills';

export function settleMessage(
  id: DraftId,
  {
    attachments,
    content,
    skill,
  }: { attachments: Attachment[]; content: string; skill?: string }
) {
  settleDraft(id, content);
  settleAttachments(id, attachments);
  settleSkill(id, skill);
}

export function useUnsentMessage(id: DraftId) {
  const [attachments, onAttachmentsChange] = useUnsentAttachments(id);
  const [draft, onDraftChange] = useOutgoingDraft(id);
  const [skill, onSkillChange] = useUnsentSkill(id);

  return {
    attachments,
    draft,
    draftId: id,
    onAttachmentsChange,
    onDraftChange,
    onSkillChange,
    skill,
  };
}
