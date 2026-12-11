# AI Chat Assistant - ox-alpha model (FREE)
# Usage: .\chat.ps1 "your message here"

param(
    [Parameter(Mandatory=$true, Position=0, ValueFromRemainingArguments=$true)]
    [string[]]$Message
)

$fullMessage = $Message -join ' '

if ([string]::IsNullOrWhiteSpace($fullMessage)) {
    Write-Host ""
    Write-Host "❌ Usage: .\chat.ps1 `"your message here`"" -ForegroundColor Red
    Write-Host ""
    Write-Host "Examples:" -ForegroundColor Yellow
    Write-Host "  .\chat.ps1 `"Write a function to sort an array`""
    Write-Host "  .\chat.ps1 `"Explain how promises work in JavaScript`""
    Write-Host "  .\chat.ps1 `"Debug this code: console.log(undefined.value)`""
    Write-Host ""
    exit 1
}

node chat-simple.js $fullMessage
