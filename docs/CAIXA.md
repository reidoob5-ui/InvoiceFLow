# Caixa, histórico de documentos e anti-duplicação

- **/caixa** — venda de balcão (sem seguradora). Emite uma *Factura-Recibo* (série `FR`) já paga, com pagamento registado. Papel `CASHIER` (Operador de caixa): vende, não anula nem emite notas de crédito.
- **/documentos** — pesquisa por tipo (Factura, Factura-Recibo, Nota de Crédito), número, cliente, estado, operador e intervalo de **data e hora com segundos** (hora de Luanda). Serve de painel de operadores para o informático.
- **Anti-duplicação (2 níveis)**: (1) cada venda no ecrã tem uma chave de idempotência única (índice único na BD); (2) mesma venda (operador + cliente + linhas + total + método) em 15 s devolve a factura existente. Duplo clique → uma só factura e um só número.
- **Eliminar**: documentos emitidos não se apagam (obrigação de integridade/auditoria). Anula-se com motivo (se não paga) ou corrige-se com nota de crédito/devolução (se paga), via "Abrir / anular". Só perfis com `invoices:delete`.
- **Aviso**: o InvoiceFlow ainda não está certificado pela AGT; a Factura-Recibo não é enviada à AGT por este módulo.
- **Migração**: aplicar `npm run db:deploy` (migration `20261224000000_caixa_documentos`) antes de usar.
