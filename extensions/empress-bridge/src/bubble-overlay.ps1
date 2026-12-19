param(
    [string]$Text = '',
    [string]$TextBase64 = '',
    [string]$ChoiceTag = '',
    [string]$ChoiceTagBase64 = '',
    [string]$Title = 'Xixi Commentary',
    [string]$TitleBase64 = '',
    [int]$DurationMs = 4500,
    [int]$MarginRight = 24,
    [int]$MarginBottom = 56,
    [string]$ControlFile = '',
    [switch]$Daemon
)

$ErrorActionPreference = 'Stop'

function Decode-Utf8Base64 {
    param([string]$B64, [string]$Fallback)
    if (-not [string]::IsNullOrEmpty($B64)) {
        return [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($B64))
    }
    return $Fallback
}

$displayText = Decode-Utf8Base64 -B64 $TextBase64 -Fallback $Text
$displayTag = Decode-Utf8Base64 -B64 $ChoiceTagBase64 -Fallback $ChoiceTag
$displayTitle = Decode-Utf8Base64 -B64 $TitleBase64 -Fallback $Title

Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName WindowsBase

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None"
        AllowsTransparency="True"
        Background="Transparent"
        Topmost="True"
        ShowInTaskbar="False"
        ShowActivated="False"
        Focusable="False"
        IsHitTestVisible="False"
        ResizeMode="NoResize"
        SizeToContent="Height"
        Width="372">
    <Border x:Name="CardBorder"
            Margin="8"
            CornerRadius="16"
            Padding="16,12,16,14"
            Background="#E6121C2B"
            BorderBrush="#CC4CC9F0"
            BorderThickness="1.5">
        <Border.Effect>
            <DropShadowEffect Color="#000000" BlurRadius="16" ShadowDepth="4" Opacity="0.55"/>
        </Border.Effect>
        <StackPanel>
            <DockPanel LastChildFill="False" Margin="0,0,0,6">
                <TextBlock x:Name="TitleLabel"
                           DockPanel.Dock="Left"
                           Foreground="#72EFDD"
                           FontFamily="Microsoft YaHei UI"
                           FontWeight="Bold"
                           FontSize="12.5"
                           Text="Xixi"/>
                <Border x:Name="ChoiceBadge"
                        DockPanel.Dock="Right"
                        CornerRadius="8"
                        Padding="8,2,8,2"
                        Background="#334CC9F0"
                        BorderBrush="#804CC9F0"
                        BorderThickness="1"
                        Visibility="Collapsed">
                    <TextBlock x:Name="ChoiceLabel"
                               Foreground="#E0FBFC"
                               FontFamily="Microsoft YaHei UI"
                               FontWeight="SemiBold"
                               FontSize="11.5"
                               Text=""/>
                </Border>
            </DockPanel>
            <TextBlock x:Name="BodyLabel"
                       Foreground="#F8FAFC"
                       FontFamily="Microsoft YaHei UI"
                       FontSize="15"
                       FontWeight="Medium"
                       TextWrapping="Wrap"
                       LineHeight="22"
                       Text=""/>
        </StackPanel>
    </Border>
</Window>
'@

$reader = New-Object System.Xml.XmlNodeReader($xaml)
$window = [Windows.Markup.XamlReader]::Load($reader)

$titleLabel = $window.FindName('TitleLabel')
$bodyLabel = $window.FindName('BodyLabel')
$choiceLabel = $window.FindName('ChoiceLabel')
$choiceBadge = $window.FindName('ChoiceBadge')

function Update-BubbleContent {
    param([string]$NewTitle, [string]$NewText, [string]$NewTag)
    if (-not [string]::IsNullOrEmpty($NewTitle)) {
        $titleLabel.Text = $NewTitle
    }
    $bodyLabel.Text = $NewText
    if (-not [string]::IsNullOrEmpty($NewTag)) {
        $choiceLabel.Text = $NewTag
        $choiceBadge.Visibility = [System.Windows.Visibility]::Visible
    } else {
        $choiceBadge.Visibility = [System.Windows.Visibility]::Collapsed
    }
    $window.UpdateLayout()
    $workArea = [System.Windows.SystemParameters]::WorkArea
    $window.Left = $workArea.Right - $window.Width - $MarginRight
    $window.Top = $workArea.Bottom - $window.ActualHeight - $MarginBottom
}

$window.Add_Loaded({
    Update-BubbleContent -NewTitle $displayTitle -NewText $displayText -NewTag $displayTag
})

if ($Daemon -and -not [string]::IsNullOrEmpty($ControlFile)) {
    $script:lastWriteTicks = [long]0
    $pollTimer = New-Object System.Windows.Threading.DispatcherTimer
    $pollTimer.Interval = [TimeSpan]::FromMilliseconds(250)
    $pollTimer.Add_Tick({
        if (Test-Path -LiteralPath $ControlFile) {
            try {
                $fi = Get-Item -LiteralPath $ControlFile
                if ($fi.LastWriteTimeUtc.Ticks -ne $script:lastWriteTicks) {
                    $script:lastWriteTicks = $fi.LastWriteTimeUtc.Ticks
                    $raw = [System.IO.File]::ReadAllText($ControlFile, [System.Text.Encoding]::UTF8)
                    $msg = $raw | ConvertFrom-Json
                    if ($msg.action -eq 'close') {
                        $pollTimer.Stop()
                        $window.Close()
                        return
                    }
                    Update-BubbleContent -NewTitle ($msg.title) -NewText ($msg.liveComment) -NewTag ($msg.choiceTag)
                    $window.Opacity = 1.0
                }
            } catch {
                # Ignore transient concurrent write
            }
        }
    })
    $pollTimer.Start()
} else {
    $closeTimer = New-Object System.Windows.Threading.DispatcherTimer
    $closeTimer.Interval = [TimeSpan]::FromMilliseconds([Math]::Max(300, $DurationMs))
    $closeTimer.Add_Tick({
        $closeTimer.Stop()
        $window.Close()
    })
    $closeTimer.Start()
}

$null = $window.ShowDialog()
exit 0
