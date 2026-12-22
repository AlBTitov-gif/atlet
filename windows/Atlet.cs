using System;
using System.IO;
using System.Threading;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class Atlet : Form {
    readonly WebView2 web = new WebView2();
    readonly string profile;
    const string Home = "https://atlet.local/index.html";
    bool closing;

    [STAThread]
    static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool test = args.Length == 1 && args[0] == "--smoke-test";
        bool first;
        using (var mutex = new Mutex(true, @"Local\Atlet.Desktop." + (test ? "test" : "app"), out first)) {
            if (!first) { MessageBox.Show("Атлет уже открыт. Перейдите к окну на панели задач.", "Атлет"); return; }
            var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                   "Atlet", test ? "Test-Desktop" : "Desktop");
            Application.Run(new Atlet(dir, test));
        }
    }

    Atlet(string dir, bool test) {
        profile = dir;
        Text = "Атлет — дневник тренировок";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(420, 470);
        var bounds = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1360, bounds.Width), Math.Min(900, bounds.Height));
        BackColor = web.DefaultBackgroundColor = Color.FromArgb(11,12,15);
        web.Dock = DockStyle.Fill;
        web.AllowExternalDrop = false;
        Controls.Add(web);
        Shown += async delegate {
            try {
                Directory.CreateDirectory(profile);
                var env = await CoreWebView2Environment.CreateAsync(null, profile);
                await web.EnsureCoreWebView2Async(env);
                var core = web.CoreWebView2;
                var installed = Directory.GetCreationTime(Application.StartupPath)
                    .ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
                await core.AddScriptToExecuteOnDocumentCreatedAsync("window.atletInstalledOn = '" + installed + "';");
                core.SetVirtualHostNameToFolderMapping("atlet.local", Path.Combine(Application.StartupPath, "app"),
                    CoreWebView2HostResourceAccessKind.Deny);
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.IsWebMessageEnabled = false;
                core.Settings.IsPasswordAutosaveEnabled = false;
                core.Settings.IsGeneralAutofillEnabled = false;
                core.NewWindowRequested += (s,e) => e.Handled = true;
                core.NavigationStarting += (s,e) => e.Cancel = e.Uri.Split('#')[0] != Home;
                core.DownloadStarting += (s,e) => {
                    using (var dialog = new SaveFileDialog { FileName = Path.GetFileName(e.ResultFilePath), Title = "Сохранить файл Атлета" }) {
                        if (dialog.ShowDialog(this) != DialogResult.OK) e.Cancel = true;
                        else e.ResultFilePath = dialog.FileName;
                    }
                };
                if (test) {
                    core.NavigationCompleted += async (s,e) => {
                        var result = await core.ExecuteScriptAsync("!!(document.querySelector('.week-card') && document.querySelector('[data-action=cloud-sync]') && crypto.subtle && indexedDB)");
                        using (var stream = File.Create(Path.Combine(Application.StartupPath, "smoke.png")))
                            await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
                        Environment.ExitCode = result == "true" ? 0 : 2;
                        closing = true;
                        Close();
                    };
                }
                core.Navigate(Home);
            } catch (Exception ex) {
                Environment.ExitCode = 1;
                if (test) File.WriteAllText(Path.Combine(Application.StartupPath,"smoke-error.txt"),profile + "\n" + ex.ToString());
                else MessageBox.Show("Не удалось запустить Атлет. Проверьте установку Microsoft Edge WebView2.\n" + ex.Message, "Атлет");
                closing = true;
                Close();
            }
        };
        FormClosing += async (sender, e) => {
            if (closing || web.CoreWebView2 == null || e.CloseReason == CloseReason.WindowsShutDown) return;
            e.Cancel = true;
            if (!Enabled) return;
            Enabled = false;
            try {
                var saved = await web.CoreWebView2.ExecuteScriptAsync("window.atletSave?.()");
                if (saved != "true" && MessageBox.Show("Не удалось подтвердить сохранение. Всё равно закрыть окно?", "Атлет",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
            } catch { if (MessageBox.Show("Окно не отвечает. Закрыть?", "Атлет", MessageBoxButtons.YesNo) != DialogResult.Yes) return; }
            finally { Enabled = true; }
            closing = true;
            BeginInvoke(new Action(Close));
        };
    }
}
