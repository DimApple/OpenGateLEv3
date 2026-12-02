import type { Template } from './templates';
/** Paired originals use the PDF so forms retain their layout. Native templates use the word processor. */
export function templateCopyKind(template: Pick<Template, 'originals'>): 'pdf' | 'document' { return template.originals ? 'pdf' : 'document'; }
