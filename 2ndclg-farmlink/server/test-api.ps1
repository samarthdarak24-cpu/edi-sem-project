$body = @{email='samarth@kisanexus.com';password='password123'} | ConvertTo-Json
try {
  $login = Invoke-WebRequest -Uri 'http://localhost:3001/api/auth/login' -Method POST -ContentType 'application/json' -Body $body -UseBasicParsing
  $token = ($login.Content | ConvertFrom-Json).token
  
  $qualityBody = @{imageUrl='https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=600&q=80';cropId='crop-tomato';cropName='Tomato'} | ConvertTo-Json
  $r = Invoke-WebRequest -Uri 'http://localhost:3001/api/quality/analyze' -Method POST -ContentType 'application/json' -Headers @{"Authorization"="Bearer $token"} -Body ([System.Text.Encoding]::UTF8.GetBytes($qualityBody)) -UseBasicParsing
  Write-Host "Status: $($r.StatusCode)"
  $data = $r.Content | ConvertFrom-Json
  Write-Host "Score: $($data.result.score)"
  Write-Host "Grade: $($data.result.grade)"
  Write-Host "Confidence: $($data.result.confidence)"
  Write-Host "Certificate: $($data.certificate.certificateNumber)"
} catch {
  Write-Host "Error: $($_.Exception.Message)"
  $streamReader = [System.IO.StreamReader]::new($_.Exception.Response.GetResponseStream())
  $errBody = $streamReader.ReadToEnd()
  Write-Host $errBody
}
