import { onTestFinished } from 'bun:test';

import { db } from '../src/core/db';

export async function withoutOldKeys() {
  await db.$client.unsafe(`
    alter table workspace_member drop constraint workspace_member_email_unique;
    drop index provider_credential_provider_id_unique, spend_budget_owner_id_unique;
  `);

  onTestFinished(async () => {
    await db.$client.unsafe(`
      delete from workspace_member where workspace_id <> 1;
      delete from provider_credential where workspace_id <> 1;
      delete from spend_budget where workspace_id <> 1;

      alter table workspace_member
        drop constraint workspace_member_workspace_id_email_unique,
        drop constraint workspace_member_workspace_id_user_id_unique;
      alter table workspace_member
        add constraint workspace_member_email_unique unique (email);
      alter table workspace_member
        add constraint workspace_member_workspace_id_email_unique
        unique (workspace_id, email);
      alter table workspace_member
        add constraint workspace_member_workspace_id_user_id_unique
        unique (workspace_id, user_id);

      alter table provider_credential
        drop constraint provider_credential_workspace_id_provider_id_pk;
      create unique index provider_credential_provider_id_unique
        on provider_credential (provider_id);
      alter table provider_credential
        add constraint provider_credential_workspace_id_provider_id_pk
        primary key (workspace_id, provider_id);

      alter table spend_budget
        drop constraint spend_budget_owner_id_workspace_id_pk;
      create unique index spend_budget_owner_id_unique on spend_budget (owner_id);
      alter table spend_budget
        add constraint spend_budget_owner_id_workspace_id_pk
        primary key (owner_id, workspace_id);
    `);
  });
}
