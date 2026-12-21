# Fluxo de trabalho com o Claude

1. **Pedir uma etapa por vez**, citando o número do roadmap ("Executar Etapa 04 — fundação").
2. O Claude **analisa e planeja** e devolve arquivos a criar ou alterar e os riscos. Ainda não escreve código.
3. Você **autoriza** (ou ajusta o plano).
4. O Claude **implementa** a alteração mínima, **testa**, atualiza a documentação e o changelog.
5. O Claude entrega o **relatório de entrega** (modelo no `CLAUDE.md`).
6. Você **aprova** depois da demonstração. Só então a parcela é paga e a próxima etapa é liberada.

## Mensagem modelo para abrir uma etapa
> Leia CLAUDE.md e MED_IA_ROADMAP.md. Execute somente a Etapa XX. Comece pela análise e pelo plano e aguarde minha autorização antes de alterar qualquer arquivo.
