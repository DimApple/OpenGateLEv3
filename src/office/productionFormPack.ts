import type { Template } from './templates';

export const wanderingRoseForms = [
  ['1st-AD_BREAKDOWN_SHEET', 'Breakdown sheet (1st AD)', '1st AD', 'Fillable scene breakdown form for the 1st AD.'],
  ['1st-AD_CALL_SHEET_1', 'Call sheet (1st AD)', '1st AD', 'Fillable production call sheet form.'],
  ['1st-AD_CAST_SIGN-IN_SHEET', 'Cast sign-in sheet', '1st AD', 'Printable cast in/out and meal sign-in log.'],
  ['1st-AD_CREW_SIGN-IN_SHEET_1', 'Crew sign-in sheet', '1st AD', 'Printable crew call, meal, and wrap sign-in log.'],
  ['1st-AD_LOCATION_AGREEMENT', 'Location agreement (1st AD)', 'Locations', 'Fillable location release and access agreement; review before signing.'],
  ['1st-AD_SETUP_SCHEDULE_2', 'Setup schedule', '1st AD', 'Fillable shoot-day camera setup and timing schedule.'],
  ['1st-AD_WALKIE_SIGN_OUT_SHEET', 'Walkie sign-out sheet', '1st AD', 'Printable walkie-talkie and headset check-out log.'],
  ['Assistant-Cam_CAMERA_REPORT', 'Camera report (AC)', 'Camera & Sound', 'Fillable camera roll, lens, FPS, and slate report.'],
  ['Field-Mixer_SOUND_REPORT', 'Sound report', 'Camera & Sound', 'Fillable production sound roll, track, and take log.'],
  ['Producer_ACTOR_PERFORMANCE_AGREEMENT_1', 'Actor performance agreement', 'Cast', 'Fillable cast performance agreement; review before signing.'],
  ['Producer_CREW_DEAL_MEMO', 'Crew deal memo (Wandering Rose)', 'Crew', 'Fillable 3-page crew deal memo; review before signing.'],
  ['Producer_DAILY_PRODUCTION_REPORT', 'Daily production report (Producer)', 'Production', 'Fillable 2-page daily production report for shoot days.'],
  ['Producer_MINOR_RELEASE', 'Minor release (Wandering Rose)', 'Cast', 'Fillable parent/guardian release for minors; review before signing.'],
  ['Producer_MUSIC_RELEASE', 'Music release', 'Music', 'Fillable music rights release form; review before signing.'],
  ['Producer_ON_CAMERA_RELEASE_1', 'On-camera release', 'Appearances and materials', 'Fillable on-camera appearance release; review before signing.'],
  ['Producer_WAIVER_OF_LIABILITY', 'Waiver of liability', 'Releases', 'Fillable general production liability waiver; review before signing.'],
  ['Script-Sup_DAILY_CONTINUITY_LOG', 'Daily continuity log', 'Script Supervisor', 'Fillable script supervisor scene/take continuity sheet.'],
  ['Script-Sup_DAILY_PROGRESS_REPORT', 'Daily progress report', 'Script Supervisor', 'Fillable script supervisor daily pages and timing report.'],
] as const;

const SOURCE = 'Wandering Rose Production Forms — fillable PDF production packet.';

/** Parse the bundled Wandering Rose PDF production forms archive. */
export async function readProductionFormPack(file: Blob): Promise<Template[]> {
  if (file.size > 20 * 1024 * 1024) throw Error('Production forms ZIP exceeds 20 MiB.');
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const entries = Object.values(zip.files).filter((e) => !e.dir);
  const result: Template[] = [];
  for (const [basename, title, category, description] of wanderingRoseForms) {
    const entry = entries.find((e) => e.name.split('/').pop() === `${basename}.pdf`);
    if (!entry) throw Error(`Missing ${basename}.pdf in production forms pack.`);
    const buf = await entry.async('arraybuffer');
    if (buf.byteLength > 5 * 1024 * 1024) throw Error(`Template ${basename}.pdf exceeds 5 MiB.`);
    result.push({
      id: `wr-${basename.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      title,
      category,
      description,
      source: SOURCE,
      badge: 'Wandering Rose',
      body: [],
      originals: {
        pdf: new Blob([buf], { type: 'application/pdf' }),
        basename,
      },
    });
  }
  return result;
}
