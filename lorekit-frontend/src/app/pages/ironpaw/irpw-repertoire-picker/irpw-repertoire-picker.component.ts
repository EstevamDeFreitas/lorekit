import { Component, inject, Injector, output, input, TemplateRef, viewChild } from '@angular/core';
import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { ButtonComponent } from '../../../components/button/button.component';
import { InputComponent } from '../../../components/input/input.component';
import { Entry, IrpwRepertoireService, TYPES, copyAbility, entryKey, weaknessCopy } from '../../../services/irpw-repertoire.service';
import { IrpwVocationHability as Ability } from '../../../models/irpw-vocation.model';

@Component({
  selector: 'irpw-repertoire-picker',
  imports: [ButtonComponent, InputComponent],
  template: `
    <ng-content />
    <ng-template #catalog>
      <section class="irpw-glass-dialog">
        <header>
          <h2>{{ weaknesses() ? 'Fraquezas' : 'Poderes, magias e passivas' }}</h2>
          <app-button nativeType="button" size="xs" buttonType="secondary" label="Fechar" icon="fa-xmark" (click)="close()" />
        </header>
        <app-input label="Buscar no catálogo" type="search" placeholder="Nome, efeito, tipo ou origem" [(value)]="query" />
        <div class="scrollbar-dark">
          @for (e of rows; track e.key) {
            <label [class.selected]="chosen.has(e)">
              <input type="checkbox" [checked]="chosen.has(e)" (change)="chosen.has(e) ? chosen.delete(e) : chosen.add(e)">
              <span><strong>{{ e.ability.name || 'Sem nome' }}</strong>
                <small>{{ e.weakness ? 'Fraqueza' : types[e.ability.type!] }} · {{ e.origin }}</small>
                {{ e.ability.description }}
              </span>
            </label>
          } @empty { <p>Nenhuma entrada disponível.</p> }
        </div>
        <footer>
          <span>{{ rows.length }} resultados</span>
          <app-button nativeType="button" size="sm" [disabled]="!chosen.size" [label]="'Adicionar seleção (' + chosen.size + ')'" (click)="apply()" />
        </footer>
      </section>
    </ng-template>
  `,
  styles: [`
    :host { display:contents; }
    section { display:grid; grid-template-rows:auto auto minmax(0,1fr) auto; gap:1rem; padding:clamp(1rem,3vw,1.6rem); width:100%; height:min(80dvh,46rem); }
    header,footer { display:flex; gap:.5rem; align-items:center; justify-content:space-between; flex-wrap:wrap; }
    h2 { font-weight:600; font-size:1.15rem; }
    div { overflow:auto; overscroll-behavior:contain; display:grid; align-content:start; gap:.5rem; }
    label { display:flex; gap:.85rem; align-items:baseline; cursor:pointer; padding:.85rem; border:1px solid #ffffff1f; border-radius:.75rem; background:#18181b80; font-size:.82rem; overflow-wrap:anywhere; }
    label:hover { background:#ffffff0d; }
    label.selected { border-color:var(--action-focus); background:color-mix(in srgb,var(--action-primary-bg) 13%,transparent); }
    small,footer { display:block; color:#b4b4be; font-size:.78rem; }
    small { margin:.2rem 0; }
    footer { display:flex; }
  `],
})
export class IrpwRepertoirePickerComponent {
  private injector = inject(Injector);
  picked = output<Ability[]>();
  weaknesses = input(false);
  private template = viewChild.required<TemplateRef<unknown>>('catalog');
  private ref?: DialogRef;
  close() { this.ref?.close(); }
  ngOnDestroy() { this.close(); }
  query = '';
  entries: Entry[] = [];
  chosen = new Set<Entry>();
  types = TYPES;
  get rows() {
    return this.entries.filter(e => [e.ability.name, e.origin, e.weakness ? 'Fraqueza' : TYPES[e.ability.type!], e.ability.description]
      .join(' ').toLowerCase().includes((this.query || '').trim().toLowerCase()));
  }
  toggle() {
    if (this.ref) return;
    this.query = '';
    this.chosen.clear();
    this.entries = this.injector.get(IrpwRepertoireService).read().entries.filter(e => !!e.weakness === this.weaknesses());
    this.ref = this.injector.get(Dialog).open(this.template(), {
      width: 'min(94vw, 56rem)', maxWidth: '94vw', ariaLabel: 'Buscar no catálogo',
      autoFocus: 'input[type=search]', restoreFocus: true,
    });
    this.ref.closed.subscribe(() => this.ref = undefined);
  }
  apply() {
    const unique = new Map([...this.chosen].map(e => [entryKey(e), e.weakness ? weaknessCopy(e.ability) : copyAbility(e.ability)]));
    this.picked.emit([...unique.values()]);
    this.close();
  }
}
