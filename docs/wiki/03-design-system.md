# Design System (resumo)

Versão 2, de 23/12/2026: Tailwind CSS 4 com componentes no padrão shadcn/ui (Radix UI nos menus e gavetas, ícones Lucide). Em conflito com o artefato da v1 (https://claude.ai/artifact/NkAWfAo7pXMJU8gpUrLCPg), vale o código: `src/app/globals.css`.

## Como usar
- Tokens em `src/app/globals.css`, com os nomes do shadcn/ui. Nas telas, use as classes (`bg-card`, `text-muted-foreground`, `text-primary`); nunca cor solta.
- Claro e escuro seguem o sistema do usuário (`light-dark()`), sem classe extra.
- Componentes em `src/shared/ui/`. Procure ali antes de criar outro. `components.json` permite acrescentar componentes do shadcn/ui pela linha de comando.

## Cores (claro / escuro)
| Token | Claro | Escuro | Uso |
|---|---|---|---|
| background | #f4f7f8 | #0b1214 | Fundo |
| card | #ffffff | #131c1f | Cards, campos, topo |
| muted | #eef3f5 | #1c282c | Áreas de apoio, cabeçalho de tabela |
| border / input | #e0e7ea / #c3ced3 | #26343a / #3a4a51 | Divisórias / borda de campos |
| foreground | #12222a | #e6edf0 | Texto |
| muted-foreground | #566871 | #9badb5 | Texto secundário |
| primary | #0b7471 | #3fb8b3 | Ação principal, ativo |
| brand-soft | #e1f2f1 | #123130 | Fundo de selecionado, ícones |
| sidebar | #0a2f33 | #091a1d | Menu lateral (escuro nos dois modos) |
| info | #1f4f8f | #8fb4ec | Novo, agendada; itens da IA |
| success / warning / destructive | #1b7043 / #8f5100 / #b3302a | #5cc98e / #f1aa4a / #f2837a | Estados (sempre com texto); cada um tem o par `-soft` |

## Tipografia
Inter no texto; Bricolage Grotesque (`font-display`) nos títulos de página. Título de página 26/32 600 · título de card 16/24 600 · corpo 14/20 · rótulo 13 500 · apoio 12/16. Números com `tabular-nums`. JetBrains Mono só para códigos e links técnicos.

## Espaço e forma
Grade de 4px. Raios: 10 (botões, campos), 14 (cards), total (selos, filtros, avatares). Cards com borda e sombra mínima; sombra maior só no que flutua.

## Componentes (`src/shared/ui/`)
Button, Badge, TagBadge, Card, Input, Textarea, NativeSelect, SearchInput, FormField, Form, Table, Alert, Avatar, Progress, DropdownMenu, Logo (`onDark` em fundo escuro), BrandArches (curvas da logo ao fundo), Shell; em `page-parts.tsx`: PageHeader, StatCard, BrandBanner (só na tela de entrada), EmptyState, Segmented, FilterChips, Pager. O selo de situação do contato (StatusBadge) fica em `src/modules/crm/ui/contact-fields.tsx`.

## Imagens
Fotos em `src/app/_home/img/` e `src/shared/ui/img/`, geradas por IA (Stable Diffusion XL): as pessoas não existem. Depoimento fictício leva `example: true` e aparece identificado na tela.

## Regras
Um botão primário por área. Estado nunca só por cor. Selo "SDR IA" em tudo o que a IA escreveu.
