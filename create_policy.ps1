$token = "sbp_fc9d29888c509037d4c33d23ed442bfd82885852"
$headers = @{"Authorization" = "Bearer $token"; "Content-Type" = "application/json"}
$sql = 'create policy "Users manage own job matches" on public.job_matches for all using (auth.uid() = user_id) with check (auth.uid() = user_id)'
$body = @{query = $sql} | ConvertTo-Json -Depth 10
$response = Invoke-WebRequest -Uri "https://api.supabase.com/v1/projects/eilsawuqreyyaxjvcuoy/database/query" -Method POST -Headers $headers -Body $body -TimeoutSec 60
Write-Host "Status: $($response.StatusCode)"
Write-Host "Content: $($response.Content)"