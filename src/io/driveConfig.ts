// The Google OAuth "Web application" client ID for Drive backups (public, not a secret: Google ties it
// to the web addresses it may be used from). Empty = Drive backup is hidden. Set it here, or build
// with VITE_GOOGLE_CLIENT_ID. Setup steps: docs/DRIVE_BACKUP_SETUP.md.
export const GOOGLE_CLIENT_ID: string = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '';
