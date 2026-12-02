import { describe, it, expect } from 'vitest';
import { needsShellBack, workspaces, officeTabs } from './workspaces';
describe('shell back visibility',()=>{
 it('hides redundant back controls for direct tabs',()=>{for(const w of workspaces)expect(needsShellBack(w.tab)).toBe(false);for(const t of officeTabs)expect(needsShellBack(t)).toBe(false);});
 it('keeps navigation for nested tools',()=>{expect(needsShellBack('setup')).toBe(true);expect(needsShellBack('titlepage')).toBe(true);});
});
