insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('hanyu-private','hanyu-private',false,10485760,array['application/octet-stream'])
on conflict(id) do nothing;
