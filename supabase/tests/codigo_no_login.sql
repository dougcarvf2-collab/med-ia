-- O ajuste nasce desligado, é único e só o servidor muda.
begin;
do $$ begin
  if (select mfa_required from public.platform_settings) then raise exception 'FALHOU: nasceu ligado'; end if;
  begin insert into public.platform_settings (id) values (false); raise exception 'FALHOU: segunda linha';
  exception when check_violation then null; end;
end $$;
set local role authenticated;
do $$ begin
  if (select count(*) from public.platform_settings) <> 1 then raise exception 'FALHOU: logado não lê'; end if;
  begin update public.platform_settings set mfa_required = true; raise exception 'FALHOU: logado mudou';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform 1 from public.platform_settings; raise exception 'FALHOU: visitante lê';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;
update public.platform_settings set mfa_required = true;
reset role;
do $$ begin
  if not (select mfa_required from public.platform_settings) then raise exception 'FALHOU: servidor não mudou'; end if;
end $$;
\echo codigo_no_login ok
rollback;
