-- CASL (Canada's anti-spam law): commercial emails must identify the sender with a mailing address.
alter table public.businesses add column if not exists mailing_address text not null default '';
alter table public.businesses drop constraint if exists businesses_mailing_address_len;
alter table public.businesses add constraint businesses_mailing_address_len check (char_length(mailing_address) <= 300);
