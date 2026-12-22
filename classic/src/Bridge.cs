using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using Outlook = Microsoft.Office.Interop.Outlook;

namespace ProjeYonetimi
{
    // Web arayüzünün çağırdığı köprü: chrome.webview.hostObjects.pm.<Metot>().
    // Yalnızca açık maili okur, mail penceresi açar ve yeni (gönderilmemiş) ileti hazırlar.
    [ComVisible(true), ClassInterface(ClassInterfaceType.AutoDual)]
    public class Bridge
    {
        internal Outlook.Explorer Explorer;
        internal Microsoft.Web.WebView2.Core.CoreWebView2 Core;
        private Outlook.Application App => Connect.Instance.App;

        // Ek güvence: köprüyü çağıran sayfa gerçekten bizim arayüzümüz mü?
        private bool Trusted { get { try { return Core != null && TaskPaneControl.IsOwn(Core.Source); } catch { return false; } } }

        // Seçili maili JSON olarak döndürür; mail seçili değilse boş metin.
        public string GetMail()
        {
            if (!Trusted) return "";
            try
            {
                var exp = Explorer ?? App.ActiveExplorer();
                if (exp == null || exp.Selection == null || exp.Selection.Count == 0) return "";
                if (!(exp.Selection[1] is Outlook.MailItem m)) return "";
                DateTime when = m.ReceivedTime.Year > 4000 ? m.SentOn : m.ReceivedTime;
                if (when.Year > 4000) when = m.CreationTime;
                var att = new List<string>();
                foreach (Outlook.Attachment a in m.Attachments) { try { att.Add(a.FileName); } catch { } }
                string body = "";
                try { body = m.Body ?? ""; } catch { }
                if (body.Length > 4000) body = body.Substring(0, 4000);
                return Json.Obj(
                    "itemId", m.EntryID,
                    "conversationId", SafeConv(m),
                    "subject", string.IsNullOrEmpty(m.Subject) ? "(Konu yok)" : m.Subject,
                    "from", m.SenderName ?? "",
                    "fromEmail", SenderSmtp(m),
                    "date", when.ToString("yyyy-MM-dd"),
                    "account", AccountOf(m),
                    "attachments", att,
                    "body", body);
            }
            catch (Exception e) { Log.Write("GetMail", e); return ""; }
        }

        // Kullanıcının adı ve seçili maildeki hesabı (yoksa varsayılan hesap).
        public string GetAccount()
        {
            if (!Trusted) return Json.Obj("email", "", "name", "");
            try
            {
                string name = "", email = "";
                try { name = App.Session.CurrentUser?.Name ?? ""; } catch { }
                var exp = Explorer ?? App.ActiveExplorer();
                if (exp != null && exp.Selection != null && exp.Selection.Count > 0 && exp.Selection[1] is Outlook.MailItem m) email = AccountOf(m);
                if (email == "" && App.Session.Accounts.Count > 0) email = App.Session.Accounts[1].SmtpAddress ?? "";
                if (name == "" || name.Contains("@")) name = email.Split('@')[0];
                return Json.Obj("email", email, "name", name);
            }
            catch (Exception e) { Log.Write("GetAccount", e); return Json.Obj("email", "", "name", ""); }
        }

        public bool OpenMail(string entryId)
        {
            if (!Trusted) return false;
            try { var o = App.Session.GetItemFromID(entryId); ((dynamic)o).Display(false); return true; }
            catch (Exception e) { Log.Write("OpenMail", e); return false; }
        }

        // Yeni ileti penceresi açar; göndermez, kullanıcı kontrol edip gönderir.
        public void NewMessage(string to, string subject, string html)
        {
            if (!Trusted) return;
            try
            {
                var m = (Outlook.MailItem)App.CreateItem(Outlook.OlItemType.olMailItem);
                m.To = to ?? "";
                m.Subject = subject ?? "";
                m.HTMLBody = html ?? "";
                m.Display(false);
            }
            catch (Exception e) { Log.Write("NewMessage", e); }
        }

        public void OpenWindow(string view) { if (Trusted) Connect.Instance.ShowProjectWindow(view ?? ""); }

        // --- yardımcılar ---
        private static string SafeConv(Outlook.MailItem m) { try { return m.ConversationID ?? ""; } catch { return ""; } }

        private static string SenderSmtp(Outlook.MailItem m)
        {
            try
            {
                if (m.SenderEmailType == "EX") return m.Sender?.GetExchangeUser()?.PrimarySmtpAddress ?? "";
                return m.SenderEmailAddress ?? "";
            }
            catch { return ""; }
        }

        // Mailin bulunduğu posta kutusunun adresi: Gmail, Outlook.com, iş hesabı fark etmez.
        private string AccountOf(Outlook.MailItem m)
        {
            try
            {
                var store = ((Outlook.MAPIFolder)m.Parent).Store;
                foreach (Outlook.Account a in App.Session.Accounts)
                {
                    try { if (a.DeliveryStore != null && a.DeliveryStore.StoreID == store.StoreID) return a.SmtpAddress ?? ""; } catch { }
                }
                return store.DisplayName ?? "";
            }
            catch { return ""; }
        }
    }

    internal static class Json
    {
        public static string Obj(params object[] kv)
        {
            var sb = new StringBuilder("{");
            for (int i = 0; i < kv.Length; i += 2)
            {
                if (i > 0) sb.Append(',');
                sb.Append(Str((string)kv[i])).Append(':').Append(Val(kv[i + 1]));
            }
            return sb.Append('}').ToString();
        }

        private static string Val(object v)
        {
            if (v is IEnumerable<string> list && !(v is string))
            {
                var parts = new List<string>();
                foreach (var s in list) parts.Add(Str(s));
                return "[" + string.Join(",", parts) + "]";
            }
            return Str(v?.ToString() ?? "");
        }

        public static string Str(string s)
        {
            var sb = new StringBuilder("\"");
            foreach (char c in s ?? "")
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20 || c == '\u2028' || c == '\u2029') sb.Append("\\u").Append(((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            return sb.Append('"').ToString();
        }
    }

    // Hataları Outlook'u bozmadan bir dosyaya yazar: %LOCALAPPDATA%\ProjeYonetimi\hata.log
    internal static class Log
    {
        public static void Write(string where, Exception e) => Append($"{where}: {e}");
        public static void Info(string what) => Append(what);

        private static void Append(string line)
        {
            try
            {
                string dir = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ProjeYonetimi");
                System.IO.Directory.CreateDirectory(dir);
                System.IO.File.AppendAllText(System.IO.Path.Combine(dir, "hata.log"), $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {line}\r\n");
            }
            catch { }
        }
    }
}
