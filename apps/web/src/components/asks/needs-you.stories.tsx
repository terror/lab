import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { ApprovalCard } from './approval-card';
import { QuestionCard } from './question-card';

const meta = preview.meta({
  decorators: [themes],
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
  title: 'Patterns/Needs you',
});

const options = [
  'Weeknight recipes',
  'Balcony garden',
  'Leave them where they are',
];

const question =
  'Two recipe chats are also about the balcony garden. Where should they go?';

export const Question = meta.story({
  render: () => (
    <QuestionCard
      active
      answer={undefined}
      callId='call-1'
      conversationId={1}
      options={options}
      question={question}
    />
  ),
});

export const Approval = meta.story({
  render: () => (
    <ApprovalCard
      active
      approvals={[
        {
          action: 'Change the “Monday motivation” scheduled task',
          callId: 'call-2',
          summary: [
            'Schedule: Every Monday at 9:00 AM, New York time',
            'Prompt: Send a short nudge for the week ahead.',
          ],
        },
      ]}
      conversationId={1}
    />
  ),
});

export const ConnectorApproval = meta.story({
  render: () => (
    <ApprovalCard
      active
      approvals={[
        {
          action: 'Use create_issue from Linear',
          callId: 'call-4',
          summary: ['title: "Water the balcony garden"'],
          tool: { connector: 1, name: 'create_issue' },
        },
      ]}
      conversationId={1}
    />
  ),
});

export const SeveralApprovals = meta.story({
  render: () => (
    <ApprovalCard
      active
      approvals={[
        'Water the balcony garden',
        'Repot the basil',
        'Order more soil',
      ].map((title, index) => ({
        action: 'Use create_issue from Linear',
        callId: `call-5/c${index}`,
        summary: [`title: "${title}"`, 'project: "Balcony"'],
        tool: { connector: 1, name: 'create_issue' },
      }))}
      conversationId={1}
    />
  ),
});

export const Stopped = meta.story({
  render: () => (
    <QuestionCard
      active={false}
      answer={undefined}
      callId='call-3'
      conversationId={1}
      options={options}
      question={question}
    />
  ),
});
