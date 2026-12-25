import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgClass } from '@angular/common';
import { StyleType } from '../../models/styles.type';
import { Params, Router, RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-button',
  host: { '[style.--button-accent]': 'accentColor()', '[class.has-accent]': '!!accentColor()', '[class.accent-primary]': "buttonType() === 'primary'" },
  imports: [NgClass, RouterLink, RouterLinkActive],
  template: `
    @if (this.route() == null){
      <button [type]="nativeType()" [ngClass]="buttonClasses" [disabled]="disabled()">
        @if (icon()){
          <i class="fa-solid" ngClass="{{icon()}}"></i>
        }
        <span>{{label()}}</span>
      </button>
    } @else if (!this.useRouteActive()) {
      <a [routerLink]="this.route()" [ngClass]="buttonClasses" >
        @if (icon()){
          <i class="fa-solid" ngClass="{{icon()}}"></i>
        }
        <span>{{label()}}</span>
      </a>
    }
    @else {
      <a [routerLink]="this.route()" [queryParams]="this.params()" [routerLinkActive]="routeActiveClass" [ngClass]="buttonClasses" >
        @if (icon()){
          <i class="fa-solid" ngClass="{{icon()}}"></i>
        }
        <span>{{label()}}</span>
      </a>
    }

  `,
  styleUrl: './button.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonComponent {
  readonly accentColor = input<string>();
  label = input.required<string>();
  buttonType = input<StyleType>('primary');
  disabled = input<boolean>(false);
  route = input<string>();
  params = input<Params>({});
  useRouteActive = input<boolean>(false);
  icon = input<string>();
  size = input<string>('md');
  nativeType = input<'button' | 'submit' | 'reset'>('submit');

  get buttonClasses():string {
    let buttonSize = this.size() == 'xs' ? 'px-3 py-1.5' : 'px-4 py-2';

    let base = `${buttonSize} rounded-lg font-medium focus:outline-none transition flex w-full text-${this.size()}`;

    if(this.icon()){
      base += ' flex-row items-center gap-2';
    }

    if(!this.useRouteActive()) {
      const types = {
          primary: 'bg-[var(--action-primary-bg,var(--color-yellow-500))] text-[color:var(--action-primary-fg,var(--color-zinc-800))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-focus,var(--color-yellow-300))]',
          secondary: 'bg-transparent text-zinc-200 hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300',
          white: 'bg-zinc-50 text-zinc-900',
          danger: 'bg-transparent text-red-300 hover:bg-red-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300',
          pink: 'bg-pink-400 text-white'
      }

      return `${base} ${types[this.buttonType()]} ${this.disabled() ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:brightness-85 active:brightness-70'}`;
    }

    const types = {
        primary: 'bg-rose-600 text-white',
        secondary: 'bg-zinc-800 text-white',
        white: 'bg-zinc-50 text-zinc-900',
        danger: 'bg-red-500 text-white',
        pink: 'bg-pink-400 text-white'
    }



    return `${base} ${this.disabled() ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:brightness-85 hover:' + types[this.buttonType()] + ' active:brightness-70'}`;
  }

  get routeActiveClass(): string {
    const types = {
        primary: 'bg-rose-600 text-white',
        secondary: 'bg-zinc-800 text-white',
        white: 'bg-zinc-50 text-zinc-900',
        danger: 'bg-red-500 text-white',
        pink: 'bg-pink-400 text-white'
    }

    return types[this.buttonType()];
  }
}
