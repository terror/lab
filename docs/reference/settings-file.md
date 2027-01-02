# Settings file

Lab reads these settings from `.env` in its folder, `~/lab`, when it starts.
After you change the file, run `lab restart`.

The installer fills in the ones Lab needs. Leave the two secrets as they are. If
you change `BETTER_AUTH_SECRET`, everyone is signed out and Lab can’t read the
keys you saved. If you change `POSTGRES_PASSWORD`, Lab can’t open its database.

Remove a setting you don’t use instead of leaving it empty.

| Setting              | What it does                                                                 |
| -------------------- | ---------------------------------------------------------------------------- |
| `LAB_ADMIN_EMAIL`    | The email of the admin                                                       |
| `LAB_ORIGIN`         | The address people open Lab at. Change it with `lab address`                 |
| `LAB_PORT`           | The port on this computer. 3000 unless you change it. Change the address too |
| `LAB_VERSION`        | The version that runs. `lab update` changes it                               |
| `BETTER_AUTH_SECRET` | Signs people in and encrypts saved keys                                      |
| `POSTGRES_PASSWORD`  | The password of Lab’s own database                                           |

## Limits

| Setting              | What it does                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `LAB_MONTHLY_LIMIT`  | How many dollars each person can spend a month, unless you set theirs. 20 unless you change it                    |
| `LAB_STORAGE_LIMIT`  | How many megabytes each person can store. 1,000 unless you change it                                              |
| `LAB_COMPUTER_USERS` | Who can use [Lab’s computer](../start/computer.md): `admin` or `everyone`                                         |
| `LAB_ALLOWED_EMAILS` | With Google sign-in, emails that don’t need an invite, separated by commas. `*@example.com` allows a whole domain |

The first two don’t apply to the admin.

## Error reports

Lab sends no error reports unless you add these.

| Setting          | What it does                                            |
| ---------------- | ------------------------------------------------------- |
| `SENTRY_DSN`     | Where errors on the server go, such as a Sentry project |
| `SENTRY_WEB_DSN` | Where errors in the web app go                          |

## A bucket for backups

Lab copies a backup a day to this bucket. See
[Updates and backups](../running/backups.md#keep-a-copy-somewhere-else).

| Setting                           | What it does                                                  |
| --------------------------------- | ------------------------------------------------------------- |
| `LAB_BACKUP_S3_BUCKET`            | The name of the bucket                                        |
| `LAB_BACKUP_S3_ENDPOINT`          | The address of the service. Leave it out for Amazon S3        |
| `LAB_BACKUP_S3_REGION`            | The region of the bucket, for Amazon S3 outside `us-east-1`   |
| `LAB_BACKUP_S3_ACCESS_KEY_ID`     | The ID of a key that can read, write and delete in the bucket |
| `LAB_BACKUP_S3_SECRET_ACCESS_KEY` | The secret of that key                                        |

## Services that need your own app

These connect to accounts, so the service wants to know which app is asking.
Make an OAuth app there and add its details here.

| Service                      | Settings                                      |
| ---------------------------- | --------------------------------------------- |
| Google sign-in               | `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` |
| Gmail and the rest of Google | `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET`   |
| GitHub                       | `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` |

For Gmail and GitHub, the redirect address is your address followed by
`/api/connectors/callback`. For Google sign-in, see
[People](../running/people.md).

The Gmail settings also connect Google Calendar, Drive, Docs, Sheets, Slides and
Tasks. In the same Google Cloud project, turn on the API and the MCP API of each
one you want, and add its scopes to the consent screen.
