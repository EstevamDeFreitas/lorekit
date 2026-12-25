import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { CheckboxDirective } from './checkbox.directive';

@Component({
  imports: [FormsModule, CheckboxDirective],
  template: `
    <label><input type="checkbox" [app-checkbox]="accent" [(ngModel)]="checked">Ativar</label>
    <input type="checkbox" disabled>
    <input type="checkbox" class="circle-checkbox">
    <input type="checkbox" role="switch">
  `,
})
class CheckFixture {
  accent = '#2277bb';
  checked = false;
}

describe('Lorekit checkboxes', () => {
  it('keeps native label and form behavior with a custom color and mixed state', async () => {
    const fixture = TestBed.createComponent(CheckFixture);
    fixture.detectChanges();
    await fixture.whenStable();
    const label: HTMLLabelElement = fixture.nativeElement.querySelector('label');
    const field = label.querySelector('input')!;
    expect(getComputedStyle(field).width).toBe('18px');
    expect(getComputedStyle(field).getPropertyValue('--checkbox-accent').trim()).toBe('#2277bb');
    field.indeterminate = true;
    expect(getComputedStyle(field, '::after').height).toBe('2px');
    label.click();
    expect(field.indeterminate).toBeFalse();
    expect(fixture.componentInstance.checked).toBeTrue();
  });

  it('styles ordinary disabled controls and leaves ratings and switches alone', () => {
    const fixture = TestBed.createComponent(CheckFixture);
    fixture.detectChanges();
    const [, disabled, rating, toggle]: HTMLInputElement[] = fixture.nativeElement.querySelectorAll('input');
    disabled.click();
    expect(disabled.checked).toBeFalse();
    expect(getComputedStyle(disabled).opacity).toBe('0.45');
    for (const control of [rating, toggle]) {
      expect(getComputedStyle(control).getPropertyValue('--check-color')).toBe('');
    }
  });
});
