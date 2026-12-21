-- MED.IA · Endurecimento apontado pelo Security Advisor do Supabase.
-- Funções de gatilho não precisam ser chamadas pela API: os gatilhos continuam disparando.
revoke execute on function public.handle_new_user(), public.enforce_seat_limit(),
  public.check_contact_tag_org(), public.check_event_org(),
  public.contact_history(), public.contact_tag_history()
  from public, anon, authenticated;
-- Funções usadas pelas políticas de RLS: só usuário logado (responde apenas sobre ele mesmo).
revoke execute on function public.is_super_admin(), public.is_member(uuid),
  public.has_org_role(uuid, public.app_role[]) from public, anon;
grant execute on function public.is_super_admin(), public.is_member(uuid),
  public.has_org_role(uuid, public.app_role[]) to authenticated;
alter function public.seat_limit(text) set search_path = '';
