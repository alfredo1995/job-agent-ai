$token = "sbp_fc9d29888c509037d4c33d23ed442bfd82885852"
$headers = @{"Authorization" = "Bearer $token"; "Content-Type" = "application/json"}
$sql = Get-Content "C:\Users\7\Documents\GitHub\job-agent-ai\migration1.sql" -Raw
$body = @{query = $sql} | ConvertTo-Json -Depth 10
$response = Invoke-WebRequest -Uri "https://api.supabase.com/v1/projects/eilsawuqreyyaxjvcuoy/database/query" -Method POST -Headers $headers -Body $body -TimeoutSec 180
Write-Host "Status: $($response.StatusCode)"
Write-Host "Content: $($response.Content)"