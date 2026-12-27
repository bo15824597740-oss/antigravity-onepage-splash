using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace OnepageHelloLauncher
{
    internal static class Native
    {
        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_SHOWWINDOW = 0x0040;
        public const int SW_RESTORE = 9;

        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    }

    internal sealed class SplashForm : Form
    {
        private readonly string _splashHtmlPath;
        private readonly string _browserPath;
        private readonly string _antigravityExe;
        private readonly string _forwardArgs;
        private readonly bool _previewOnly;

        private HttpListener _listener;
        private Thread _httpThread;
        private Process _browserProc;
        private string _tempProfileDir;
        private bool _isTempProfile;
        private IntPtr _kioskHwnd = IntPtr.Zero;

        private readonly System.Windows.Forms.Timer _topmostTimer;
        private readonly System.Windows.Forms.Timer _readyFallbackTimer;
        private readonly System.Windows.Forms.Timer _watchdogTimer;

        private byte[] _splashBytes;
        private bool _readyHandled;
        private bool _launched;
        private bool _finishing;
        private readonly object _sync = new object();

        public SplashForm(string splashHtmlPath, string browserPath, string antigravityExe, string forwardArgs, bool previewOnly)
        {
            _splashHtmlPath = splashHtmlPath;
            _browserPath = browserPath;
            _antigravityExe = antigravityExe;
            _forwardArgs = forwardArgs;
            _previewOnly = previewOnly;

            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            Bounds = Screen.PrimaryScreen.Bounds;
            BackColor = Color.Black;
            TopMost = true;
            ShowInTaskbar = false;
            KeyPreview = true;
            Cursor.Hide();

            KeyDown += (s, e) =>
            {
                if (e.KeyCode == Keys.Escape || e.KeyCode == Keys.Space || e.KeyCode == Keys.Return)
                {
                    BeginFinish();
                }
            };
            MouseDown += (s, e) => BeginFinish();

            _topmostTimer = new System.Windows.Forms.Timer { Interval = 600 };
            _topmostTimer.Tick += (s, e) => KeepKioskTopMost();

            _readyFallbackTimer = new System.Windows.Forms.Timer { Interval = 2800 };
            _readyFallbackTimer.Tick += (s, e) =>
            {
                _readyFallbackTimer.Stop();
                OnSplashReady();
            };

            _watchdogTimer = new System.Windows.Forms.Timer { Interval = 18000 };
            _watchdogTimer.Tick += (s, e) =>
            {
                _watchdogTimer.Stop();
                BeginFinish();
            };

            Shown += (s, e) => StartSequence();
        }

        private void StartSequence()
        {
            try
            {
                _splashBytes = File.ReadAllBytes(_splashHtmlPath);
                int port = GetFreePort();
                _listener = new HttpListener();
                _listener.Prefixes.Add("http://127.0.0.1:" + port + "/");
                _listener.Start();

                _httpThread = new Thread(HttpLoop) { IsBackground = true };
                _httpThread.Start();

                bool hasOtherLauncher = false;
                try
                {
                    hasOtherLauncher = Process.GetProcessesByName(Process.GetCurrentProcess().ProcessName).Length > 1;
                }
                catch { }

                if (hasOtherLauncher)
                {
                    _isTempProfile = true;
                    _tempProfileDir = Path.Combine(
                        Path.GetTempPath(),
                        "OnepageHelloSplash_" + Process.GetCurrentProcess().Id + "_" + Environment.TickCount);
                }
                else
                {
                    _isTempProfile = false;
                    _tempProfileDir = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "OnepageHelloSplash",
                        "BrowserProfile");
                }
                Directory.CreateDirectory(_tempProfileDir);

                bool isEdge = Path.GetFileName(_browserPath).Equals("msedge.exe", StringComparison.OrdinalIgnoreCase);
                string url = "http://127.0.0.1:" + port + "/";
                string bgFlags = "--disable-background-networking --disable-component-update --disable-sync --metrics-recording-only --disable-default-apps --no-pings";
                string kioskArgs = isEdge
                    ? string.Format(
                        "--user-data-dir=\"{0}\" --kiosk \"{1}\" --edge-kiosk-type=fullscreen --no-first-run --no-default-browser-check --disable-features=TranslateUI,msEdgeSidebarV2 --force-dark-mode --autoplay-policy=no-user-gesture-required {2}",
                        _tempProfileDir, url, bgFlags)
                    : string.Format(
                        "--user-data-dir=\"{0}\" --kiosk \"{1}\" --no-first-run --no-default-browser-check --disable-features=TranslateUI --force-dark-mode --autoplay-policy=no-user-gesture-required {2}",
                        _tempProfileDir, url, bgFlags);

                _browserProc = Process.Start(new ProcessStartInfo
                {
                    FileName = _browserPath,
                    Arguments = kioskArgs,
                    UseShellExecute = false,
                    CreateNoWindow = false
                });

                _readyFallbackTimer.Start();
                _watchdogTimer.Start();
            }
            catch
            {
                EnsureAntigravityLaunched();
                Close();
            }
        }

        private void HttpLoop()
        {
            while (_listener != null && _listener.IsListening)
            {
                HttpListenerContext ctx = null;
                try
                {
                    ctx = _listener.GetContext();
                }
                catch
                {
                    break;
                }

                try
                {
                    string path = ctx.Request.Url.AbsolutePath;
                    if (path == "/" || path == "/index.html")
                    {
                        ctx.Response.ContentType = "text/html; charset=utf-8";
                        ctx.Response.ContentLength64 = _splashBytes.Length;
                        ctx.Response.OutputStream.Write(_splashBytes, 0, _splashBytes.Length);
                    }
                    else if (path == "/ready")
                    {
                        byte[] ok = Encoding.UTF8.GetBytes("ok");
                        ctx.Response.OutputStream.Write(ok, 0, ok.Length);
                        BeginInvoke((Action)OnSplashReady);
                    }
                    else if (path == "/launch")
                    {
                        byte[] ok = Encoding.UTF8.GetBytes("ok");
                        ctx.Response.OutputStream.Write(ok, 0, ok.Length);
                        BeginInvoke((Action)EnsureAntigravityLaunched);
                    }
                    else if (path == "/done")
                    {
                        byte[] ok = Encoding.UTF8.GetBytes("ok");
                        ctx.Response.OutputStream.Write(ok, 0, ok.Length);
                        BeginInvoke((Action)BeginFinish);
                    }
                    else
                    {
                        ctx.Response.StatusCode = 404;
                    }
                }
                catch { }
                finally
                {
                    try { ctx.Response.Close(); } catch { }
                }
            }
        }

        private void OnSplashReady()
        {
            if (_readyHandled || _finishing) return;
            _readyHandled = true;
            _readyFallbackTimer.Stop();

            FindKioskWindow();
            if (_kioskHwnd != IntPtr.Zero)
            {
                Native.SetWindowPos(_kioskHwnd, Native.HWND_TOPMOST, 0, 0, 0, 0,
                    Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_SHOWWINDOW);
                Native.SetForegroundWindow(_kioskHwnd);
                TopMost = false;
            }
            _topmostTimer.Start();
        }

        private void KeepKioskTopMost()
        {
            if (_finishing) return;
            if (_kioskHwnd == IntPtr.Zero)
            {
                FindKioskWindow();
                if (_kioskHwnd != IntPtr.Zero)
                {
                    TopMost = false;
                }
            }
            if (_kioskHwnd != IntPtr.Zero)
            {
                Native.SetWindowPos(_kioskHwnd, Native.HWND_TOPMOST, 0, 0, 0, 0,
                    Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE);
            }
        }

        private void FindKioskWindow()
        {
            if (_kioskHwnd != IntPtr.Zero) return;
            int targetPid = _browserProc != null ? _browserProc.Id : -1;
            IntPtr found = IntPtr.Zero;

            Native.EnumWindows((hWnd, lParam) =>
            {
                if (!Native.IsWindowVisible(hWnd)) return true;
                var sb = new StringBuilder(256);
                Native.GetWindowText(hWnd, sb, sb.Capacity);
                string title = sb.ToString();
                uint pid;
                Native.GetWindowThreadProcessId(hWnd, out pid);

                if (title.Contains("Antigravity — Onepage Hello") || (targetPid > 0 && pid == (uint)targetPid && !string.IsNullOrEmpty(title)))
                {
                    found = hWnd;
                    return false;
                }
                return true;
            }, IntPtr.Zero);

            if (found != IntPtr.Zero)
            {
                _kioskHwnd = found;
            }
        }

        private void EnsureAntigravityLaunched()
        {
            if (_previewOnly) return;
            lock (_sync)
            {
                if (_launched) return;
                _launched = true;
            }
            try
            {
                if (File.Exists(_antigravityExe))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = _antigravityExe,
                        Arguments = _forwardArgs ?? string.Empty,
                        WorkingDirectory = Path.GetDirectoryName(_antigravityExe),
                        UseShellExecute = true
                    });
                }
            }
            catch { }
        }

        private void BeginFinish()
        {
            if (_finishing) return;
            _finishing = true;
            _topmostTimer.Stop();
            _readyFallbackTimer.Stop();
            _watchdogTimer.Stop();

            EnsureAntigravityLaunched();

            // Re-raise black safety curtain before closing browser so desktop never flickers
            Opacity = 1.0;
            TopMost = true;
            Refresh();

            KillIsolatedBrowser();

            // Let Antigravity settle for a beat, bring its window to front, then fade black curtain out
            var revealTimer = new System.Windows.Forms.Timer { Interval = 220 };
            revealTimer.Tick += (s, e) =>
            {
                revealTimer.Stop();
                BringAntigravityToFront();
                StartFadeOut();
            };
            revealTimer.Start();
        }

        private void KillIsolatedBrowser()
        {
            try
            {
                if (_browserProc != null && !_browserProc.HasExited)
                {
                    var tk = Process.Start(new ProcessStartInfo
                    {
                        FileName = "taskkill.exe",
                        Arguments = "/PID " + _browserProc.Id + " /T /F",
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        WindowStyle = ProcessWindowStyle.Hidden
                    });
                    if (tk != null) tk.WaitForExit(1500);
                }
            }
            catch
            {
                try { if (_browserProc != null && !_browserProc.HasExited) _browserProc.Kill(); } catch { }
            }
        }

        private void BringAntigravityToFront()
        {
            if (_previewOnly) return;
            try
            {
                foreach (var p in Process.GetProcessesByName("Antigravity"))
                {
                    if (p.MainWindowHandle != IntPtr.Zero)
                    {
                        if (Native.IsIconic(p.MainWindowHandle))
                        {
                            Native.ShowWindow(p.MainWindowHandle, Native.SW_RESTORE);
                        }
                        Native.SetForegroundWindow(p.MainWindowHandle);
                        break;
                    }
                }
            }
            catch { }
        }

        private void StartFadeOut()
        {
            var fade = new System.Windows.Forms.Timer { Interval = 16 };
            fade.Tick += (s, e) =>
            {
                if (Opacity <= 0.08)
                {
                    fade.Stop();
                    CleanupAndExit();
                }
                else
                {
                    Opacity = Math.Max(0.0, Opacity - 0.085);
                }
            };
            fade.Start();
        }

        private void CleanupAndExit()
        {
            try { if (_listener != null) _listener.Stop(); } catch { }
            try { if (_listener != null) _listener.Close(); } catch { }
            try
            {
                if (_isTempProfile && !string.IsNullOrEmpty(_tempProfileDir) && Directory.Exists(_tempProfileDir))
                {
                    Directory.Delete(_tempProfileDir, true);
                }
            }
            catch { }
            try { Cursor.Show(); } catch { }
            Close();
        }

        public static int GetFreePort()
        {
            var l = new TcpListener(IPAddress.Loopback, 0);
            l.Start();
            int p = ((IPEndPoint)l.LocalEndpoint).Port;
            l.Stop();
            return p;
        }
    }

    internal static class Program
    {
        private const string DefaultAntigravityExe =
            @"C:\Users\28486\AppData\Local\Programs\antigravity\Antigravity.exe";

        [STAThread]
        private static int Main(string[] args)
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string splashHtml = Path.Combine(baseDir, "splash.html");
            string browserPath = FindBrowser();
            string agyExe = ResolveAntigravityExe();

            bool selfTest = false;
            bool previewOnly = false;
            var forwardList = new List<string>();

            foreach (string a in args)
            {
                if (a.Equals("--self-test", StringComparison.OrdinalIgnoreCase))
                {
                    selfTest = true;
                }
                else if (a.Equals("--preview-only", StringComparison.OrdinalIgnoreCase))
                {
                    previewOnly = true;
                }
                else
                {
                    forwardList.Add(QuoteArg(a));
                }
            }

            if (selfTest)
            {
                if (!File.Exists(splashHtml)) return 2;
                if (string.IsNullOrEmpty(browserPath) || !File.Exists(browserPath)) return 3;
                if (!File.Exists(agyExe)) return 4;
                try
                {
                    int port = SplashForm.GetFreePort();
                    using (var testListener = new HttpListener())
                    {
                        testListener.Prefixes.Add("http://127.0.0.1:" + port + "/");
                        testListener.Start();
                        testListener.Stop();
                    }
                }
                catch
                {
                    return 5;
                }
                return 0;
            }

            string forwardArgs = string.Join(" ", forwardList.ToArray());

            if (!File.Exists(splashHtml) || string.IsNullOrEmpty(browserPath))
            {
                if (!previewOnly && File.Exists(agyExe))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = agyExe,
                        Arguments = forwardArgs,
                        WorkingDirectory = Path.GetDirectoryName(agyExe),
                        UseShellExecute = true
                    });
                }
                return 0;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SplashForm(splashHtml, browserPath, agyExe, forwardArgs, previewOnly));
            return 0;
        }

        private static string FindBrowser()
        {
            string[] candidates =
            {
                @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Google\Chrome\Application\chrome.exe",
                @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
            };
            foreach (string c in candidates)
            {
                if (File.Exists(c)) return c;
            }
            return null;
        }

        private static string ResolveAntigravityExe()
        {
            if (File.Exists(DefaultAntigravityExe)) return DefaultAntigravityExe;
            string local = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                @"Programs\antigravity\Antigravity.exe");
            return local;
        }

        private static string QuoteArg(string arg)
        {
            if (string.IsNullOrEmpty(arg)) return "\"\"";
            if (arg.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return arg;
            return "\"" + arg.Replace("\"", "\\\"") + "\"";
        }
    }
}
