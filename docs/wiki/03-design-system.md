# Design System (resumo)

Fonte oficial: artefato Design System MED.IA (https://claude.ai/artifact/NkAWfAo7pXMJU8gpUrLCPg). Este resumo serve para o código; em conflito, vale o artefato.

## Cores (claro / escuro)
| Token | Claro | Escuro | Uso |
|---|---|---|---|
| surface-100 | #f5f8f9 | #0e1416 | Fundo |
| surface-200 | #ffffff | #151d20 | Cards, menu |
| surface-300 | #eef3f5 | #1c262a | Hover, cabeçalho de tabela |
| border | #dbe3e7 | #28343a | Divisórias |
| border-strong | #8a9aa2 | #5f7079 | Borda de campos |
| ink | #12222a | #e6edf0 | Texto |
| ink-muted | #566871 | #9badb5 | Texto secundário |
| brand | #0b7471 | #3fb8b3 | Ação principal, ativo |
| brand-soft | #e1f2f1 | #123130 | Fundo de ativo, etiquetas |
| accent | #1f4f8f | #8fb4ec | Itens da IA |
| success / warning / danger | #1b7043 / #8f5100 / #b3302a | #5cc98e / #f1aa4a / #f2837a | Estados (sempre com texto) |

## Tipografia
Inter. display 28/34 600 · title 20/28 600 · subtitle 16/24 600 · body 14/20 · label 13/18 500 · small 12/16. Números: JetBrains Mono 24/30.

## Espaço e forma
Grade de 4px: 4, 8, 12, 16, 24, 32. Raios: 6 (selos), 8 (botões, campos), 12 (cards, modais), 999 (avatares). Sombra só para o que flutua.

## Componentes (a construir em `src/shared/ui/`)
Button, Input, Select, Form, Modal, Table, Card, MetricCard, Sidebar, FilterChips, StatusBadge, Tag, Avatar, MessageBubble, Toast, EmptyState, Skeleton.

## Regras
Um botão primário por área. Estado nunca só por cor. Bordas em vez de sombras. Selo "SDR IA" em tudo o que a IA escreveu.
