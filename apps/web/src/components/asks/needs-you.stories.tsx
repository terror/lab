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
      approval={{
        action: 'Change the “Monday motivation” scheduled task',
        summary: [
          'Schedule: Every Monday at 9:00 AM, New York time',
          'Prompt: Send a short nudge for the week ahead.',
        ],
      }}
      callId='call-2'
      conversationId={1}
    />
  ),
});

export const ConnectorApproval = meta.story({
  render: () => (
    <ApprovalCard
      active
      approval={{
        action: 'Use create_issue from Linear',
        summary: ['title: "Water the balcony garden"'],
        tool: { connector: 1, name: 'create_issue' },
      }}
      callId='call-4'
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
