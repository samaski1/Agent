$baseUrl = "https://raw.githubusercontent.com/samaski1/Agent/main"
$repositoryRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$files = @(
    "backend/server.js",
    "frontend/src/components/PMOAIAgent.jsx",
    "frontend/src/context/AppContext.jsx",
    "frontend/src/data/mockData.js",
    "frontend/src/pages/CalendarPage.jsx",
    "frontend/src/pages/Collaboration.jsx",
    "frontend/src/pages/KnowledgeBase.jsx",
    "frontend/src/pages/ProjectDetail.jsx",
    "frontend/src/pages/Tasks.jsx",
    "frontend/src/services/agentTools.js",
    "frontend/src/services/geminiService.js",
    "frontend/src/utils/aiEngine.js"
)

Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  PMO AI Agent: Download Changed Files Only   " -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan

foreach ($file in $files) {
    # Resolve local path for Windows folder separator
    $targetPath = Join-Path $repositoryRoot $file.Replace('/', '\')
    $dir = Split-Path $targetPath -Parent
    
    # Create directory if it doesn't exist
    if (!(Test-Path $dir)) {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
    }
    
    $url = "$baseUrl/$file"
    Write-Host "Downloading: $file" -ForegroundColor Yellow
    try {
        Invoke-WebRequest -Uri $url -OutFile $targetPath -UseBasicParsing -Headers @{"Cache-Control"="no-cache"}
    } catch {
        Write-Host "❌ Error downloading $file : $_" -ForegroundColor Red
    }
}

Write-Host "==============================================" -ForegroundColor Green
Write-Host "  Success! All changed files updated locally. " -ForegroundColor Green
Write-Host "==============================================" -ForegroundColor Green
