import { TestBed } from '@angular/core/testing';
import { createDefaultVocationSkills } from '../../../models/irpw-rules.model';
import { IrpwSkillEditorComponent } from './irpw-skill-editor.component';

describe('Shared skill editor', () => {
  for (const mark of [false, true]) {
    it('sets, lowers and clears levels for ' + (mark ? 'marks' : 'vocations'), () => {
      const fixture = TestBed.createComponent(IrpwSkillEditorComponent);
      fixture.componentRef.setInput('attributes', createDefaultVocationSkills());
      fixture.componentRef.setInput('mark', mark);
      const changed = jasmine.createSpy();
      fixture.componentInstance.changed.subscribe(changed);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('input[type=number]')?.hasAttribute('max')).toBe(!mark);
      const circles = root.querySelectorAll<HTMLInputElement>('.skill-row .circle-checkbox');
      for (const level of [3, 1, 1]) {
        circles[level].click();
        fixture.detectChanges();
      }
      expect(changed).toHaveBeenCalledTimes(3);
      expect(circles[0].checked).toBeTrue();
      expect(circles[1].checked).toBeFalse();
    });
  }
});
