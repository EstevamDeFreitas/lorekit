import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { initialSheet, publicSheet, StoryNpcSheet } from '@lorekit/ironpaw';
import { AuthService } from '../../../services/auth.service';
import { StoryApiService } from '../../../services/story-api.service';
import { NpcSheetComponent } from './npc-sheet.component';

describe('Ficha de PNJ', () => {
  function setup(editable = true) {
    const data = initialSheet('Aldren', null);
    data.entries.push({ id: '1', name: 'Chave', description: '', kind: 'Item', quantity: 1, maximum: null });
    data.secrets = 'Carta escondida';
    const sheet: StoryNpcSheet = {
      id: 'npc',
      storyId: 'story',
      version: 1,
      owner: false,
      editable,
      data: editable ? data : publicSheet(data),
      speakers: [],
      editors: [],
    };
    const api = {
      post: jasmine.createSpy().and.resolveTo({}),
      get: jasmine.createSpy().and.resolveTo([sheet]),
      roll: jasmine.createSpy(),
    };
    const dialog = { close: jasmine.createSpy() };
    TestBed.configureTestingModule({
      imports: [NpcSheetComponent],
      providers: [
        provideRouter([]),
        { provide: DIALOG_DATA, useValue: { sheet } },
        { provide: DialogRef, useValue: dialog },
        { provide: AuthService, useValue: { user: signal({ id: 'user' }) } },
        { provide: StoryApiService, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(NpcSheetComponent);
    fixture.detectChanges();
    return { component: fixture.componentInstance, fixture, api, dialog };
  }
  it('revela um item isolado e mantém a próxima inclusão privada', () => {
    const { component, fixture } = setup();
    component.tab = 2;
    component.preview = true;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('article').length).toBe(0);
    component.toggle('entries:1');
    component.addEntry('Item');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('article').length).toBe(1);
    expect(publicSheet(component.data).entries.map((x) => x.name)).toEqual(['Chave']);
    expect(publicSheet(component.data).secrets).toBe('');
  });
  it('salva o estado com a revisão recebida e impede rolagem sem cena', async () => {
    const { component, api } = setup();
    component.data.current = 3;
    await component.submit('roll');
    expect(api.roll).not.toHaveBeenCalled();
    await component.submit('save');
    expect(api.post).toHaveBeenCalledWith(
      'stories/story/npc-sheets/npc',
      jasmine.objectContaining({ version: 1, data: jasmine.objectContaining({ current: 3 }) }),
    );
  });
  it('fecha a ficha aberta ao perder delegação', async () => {
    const { component, api, dialog } = setup();
    api.get.and.resolveTo([{ ...component.sheet, editable: false, version: 2 }]);
    await component.check();
    expect(dialog.close).toHaveBeenCalled();
  });
  it('mantém a edição em conflito até o usuário revisar', async () => {
    const { component, api } = setup();
    component.data.current = 4;
    api.get.and.resolveTo([{ ...component.sheet, version: 2, data: { ...component.data, current: 1 } }]);
    await component.check();
    await component.submit('save');
    expect(api.post).not.toHaveBeenCalled();
    component.reconcile(true);
    expect(component.data.current).toBe(4);
    expect(component.sheet.version).toBe(2);
  });
  it('permite foco no cabeçalho e navegação pelas quatro abas em largura estreita', () => {
    const {fixture, component} = setup();
    const host = fixture.nativeElement as HTMLElement;
    const panel = host.querySelector('section')!;
    panel.style.width = '340px';
    const first = panel.querySelector('button')!;
    first.focus();
    expect(document.activeElement).toBe(first);
    const tabs = Array.from(panel.querySelectorAll<HTMLButtonElement>('nav button'));
    expect(tabs.length).toBe(4);
    tabs.forEach((button, index) => {
      button.click();
      fixture.detectChanges();
      expect(component.tab).toBe(index);
      expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
    });
  });
  it('não envia edições de leitores', async () => {
    const { component, api } = setup(false);
    await component.submit('save');
    expect(api.post).not.toHaveBeenCalled();
  });
});
