import React, { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import * as mammoth from "mammoth";
import * as pdfjsLib from "pdfjs-dist";
import JSZip from "jszip";
import jsPDF from "jspdf";
import HistoryDrawer from "@/components/HistoryDrawer";
import { useLanguage } from "@/i18n/LanguageContext";

import { 
  Copy, Rocket, Upload, Wand2, FileText, FileType2,
  CheckCircle2, ChevronDown, RotateCcw, Volume2, Square,
  Download, FileDown, History, Lock, Sparkles 
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js`;

const FREE_LIMIT = 5;
const W_T_REGEX = /<w:t(\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
const PARA_BREAK = "\n";

const decodeXml = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

const encodeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

interface DocxState { zip: JSZip; documentXml: string; fileName: string; }
interface RunSlot { text: string; paraIndex: number; }

const extractRuns = (xml: string): { slots: RunSlot[]; plain: string } => {
  const slots: RunSlot[] = [];
  const paraRegex = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  let paraMatch: RegExpExecArray | null;
  let paraIndex = 0;
  const paragraphsText: string[] = [];
  while ((paraMatch = paraRegex.exec(xml)) !== null) {
    const paraXml = paraMatch[0];
    let runMatch: RegExpExecArray | null;
    const localRegex = new RegExp(W_T_REGEX.source, "g");
    const parts: string[] = [];
    while ((runMatch = localRegex.exec(paraXml)) !== null) {
      const decoded = decodeXml(runMatch[2]);
      slots.push({ text: decoded, paraIndex });
      parts.push(decoded);
    }
    paragraphsText.push(parts.join(""));
    paraIndex++;
  }
  return { slots, plain: paragraphsText.join(PARA_BREAK) };
};

const redistribute = (slots: RunSlot[], corrected: string): string[] => {
  const correctedParas = corrected.split(/\r?\n/);
  const byPara = new Map<number, number[]>();
  slots.forEach((s, i) => { const arr = byPara.get(s.paraIndex) ?? []; arr.push(i); byPara.set(s.paraIndex, arr); });
  const result = slots.map((s) => s.text);
  for (const [pIdx, indices] of byPara) {
    const correctedPara = correctedParas[pIdx] ?? "";
    const originalLengths = indices.map((i) => slots[i].text.length);
    const totalOriginal = originalLengths.reduce((a, b) => a + b, 0);
    if (indices.length === 1) { result[indices[0]] = correctedPara; continue; }
    if (totalOriginal === 0) { result[indices[indices.length - 1]] = correctedPara; continue; }
    let cursor = 0;
    const correctedLen = correctedPara.length;
    for (let k = 0; k < indices.length; k++) {
      const isLast = k === indices.length - 1;
      if (isLast) { result[indices[k]] = correctedPara.slice(cursor); }
      else {
        const proportion = originalLengths[k] / totalOriginal;
        let target = cursor + Math.round(proportion * correctedLen);
        if (target < cursor) target = cursor;
        if (target > correctedLen) target = correctedLen;
        const window = 15;
        let snap = target;
        for (let d = 0; d <= window; d++) {
          if (target + d <= correctedLen && /\s/.test(correctedPara[target + d - 1] ?? "")) { snap = target + d; break; }
          if (target - d > cursor && /\s/.test(correctedPara[target - d - 1] ?? "")) { snap = target - d; break; }
        }
        result[indices[k]] = correctedPara.slice(cursor, snap);
        cursor = snap;
      }
    }
  }
  return result;
};

const replaceRuns = (xml: string, newTexts: string[]): string => {
  let i = 0;
  return xml.replace(W_T_REGEX, (_match, attrs: string | undefined) => {
    const txt = newTexts[i++] ?? "";
    const attrStr = attrs && /xml:space=/.test(attrs) ? attrs : `${attrs ?? ""} xml:space="preserve"`;
    return `<w:t${attrStr}>${encodeXml(txt)}</w:t>`;
  });
};

type Tone = "Standard" | "Formal" | "Friendly" | "Academic";
const TONES: Tone[] = ["Standard", "Formal", "Friendly", "Academic"];

const Editor = () => {
  const navigate = useNavigate();

  const [inputText, setInputText] = useState("");
  const [wordLimitReached, setWordLimitReached] = useState(() => {
  return localStorage.getItem('freeWordUsed') === 'true';
  });
  const [outputText, setOutputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [count, setCount] = useState(0);
  const [isChecking, setIsChecking] = useState(true);
  const [history, setHistory] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);
  const [tone, setTone] = useState<Tone>("Standard");
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [freeWordUsed, setFreeWordUsed] = useState(() => localStorage.getItem("freeWordUsed") === "true");
  const [wordModalOpen, setWordModalOpen] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [docx, setDocx] = useState<any>(null);
  const [pdfLoaded, setPdfLoaded] = useState(false);
  const [originalSlots, setOriginalSlots] = useState([]);
  const [correctedXml, setCorrectedXml] = useState(null);
  const [correctedFileBase64, setCorrectedFileBase64] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [corrections, setCorrections] = useState<any[]>([]);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  

  // Kredi modalları
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [textCreditModalOpen, setTextCreditModalOpen] = useState(false);
  const [wordCreditModalOpen, setWordCreditModalOpen] = useState(false);
  const [buyingCredits, setBuyingCredits] = useState(false);

  // Anonim kullanıcı
  const [fingerprint, setFingerprint] = useState<string>("");
  const [anonLimitModalOpen, setAnonLimitModalOpen] = useState(false);
  const [anonResetAt, setAnonResetAt] = useState<string>("");
  const [anonRemaining, setAnonRemaining] = useState<{ text: number; word: number } | null>(() => {
  try {
    const resetAt = localStorage.getItem('anonResetAt');
    if (resetAt && new Date() > new Date(resetAt)) {
      localStorage.removeItem('anonRemaining');
      localStorage.removeItem('anonResetAt');
      return { text: 5, word: 1 };
    }
    const saved = localStorage.getItem('anonRemaining');
    return saved ? JSON.parse(saved) : { text: 5, word: 1 };
  } catch { return { text: 5, word: 1 }; }
});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const docxInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const { user, isPro } = useAuth();
  const { t, language } = useLanguage();

 const limitReached = !isPro && !!user && count >= FREE_LIMIT && !docx;
 const remaining = Math.max(0, FREE_LIMIT - count);
 const hasInput = !!inputText.trim();

const buttonLabel = isChecking
  ? t.editor.checkingCredits
  : loading ? t.editor.fixing
  : limitReached && !docx ? t.editor.upgradeToPro
  : !user
    ? anonRemaining !== null && !docx
      ? `${t.editor.fixMyText} (${anonRemaining.text}/5)`
      : t.editor.fixMyText
    : isPro ? t.buttons.fixText : docx ? t.buttons.fixText : `${t.buttons.fixText} (${remaining})`;
  // Fingerprint oluştur
  useEffect(() => {
    const generateFingerprint = async () => {
      const components = [
        navigator.userAgent,
        navigator.language,
        screen.width + 'x' + screen.height,
        screen.colorDepth,
        new Date().getTimezoneOffset(),
        navigator.hardwareConcurrency,
        navigator.platform,
      ].join('|');
      const encoder = new TextEncoder();
      const data = encoder.encode(components);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      setFingerprint(hashHex);
    };
    generateFingerprint();
  }, []);
  useEffect(() => {
  if (user) {
    // freeWordUsed'ü SILME — Pro kullanıcıysa zaten isPro kontrol ediyor
    localStorage.removeItem('anonRemaining');
    // Sadece Pro ise word limitini sıfırla
    if (isPro) {
      localStorage.removeItem('freeWordUsed');
      setFreeWordUsed(false);
      setWordLimitReached(false);
    }
  }
}, [user, isPro]);

  // payment=success kontrolü
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentType = params.get('type');
    if (params.get('payment') === 'success') {
      if (paymentType === 'extra_text_credits') {
        toast.success('🎉 100 text credits added to your account!', { duration: 5000 });
      } else if (paymentType === 'extra_word_credits') {
        toast.success('🎉 25 Word credits added to your account!', { duration: 5000 });
      } else {
        toast.success('🎉 20 PDF credits added to your account!', { duration: 5000 });
      }
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

const handleFix = async () => {
    if (!isPro && docxInputRef.current?.files?.[0] && (freeWordUsed || wordLimitReached)) {
      setWordModalOpen(true);
      return;
    }
    const currentWordFile = docxInputRef.current?.files?.[0];
    if ((!currentWordFile && !inputText) || loading || limitReached) return;

    setLoading(true);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authToken = session?.access_token || null;

      if (currentWordFile) {
        const reader = new FileReader();
        reader.readAsDataURL(currentWordFile);
        reader.onload = async () => {
          try {
            const base64 = (reader.result as string).split(',')[1];
            const res = await fetch('https://qpfrckcumebcvwljdxfw.supabase.co/functions/v1/fix-text', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}),
              },
              body: JSON.stringify({ fileBase64: base64, fileName: currentWordFile.name, tone: tone, isFile: true, fingerprint })
            });
            const data = await res.json();
            
            if (!res.ok) {
              if (res.status === 429 || (data.error && data.error.toLowerCase().includes('limit'))) {
                if (!user) {
                  setAnonRemaining({ text: 0, word: 0 });
                  localStorage.setItem('anonRemaining', JSON.stringify({ text: 0, word: 0 }));
                  const resetTime = data.resetAt || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
                  setAnonResetAt(resetTime);
                  localStorage.setItem('anonResetAt', resetTime);
                  setAnonLimitModalOpen(true); 
                  setLoading(false); 
                  return;
                }
              }
              if (data.limitReason === 'word_limit_buy_more') { setWordCreditModalOpen(true); setLoading(false); return; }
              if (data.limitReason === 'pdf_limit_buy_more') { setCreditModalOpen(true); setLoading(false); return; }
              if (data.limitReason === 'text_limit_buy_more') { setTextCreditModalOpen(true); setLoading(false); return; }
              if (data.limitReason === 'daily_word_limit') {
                setFreeWordUsed(true);
                setWordLimitReached(true);
                localStorage.setItem('freeWordUsed', 'true');
                setWordModalOpen(true);
                setLoading(false);
                return;
              }
              toast.error(data.error || (
                res.status === 401 || res.status === 403 ? t.errors.unauthorized
                : res.status === 429 ? t.errors.limitReached
                : `${t.errors.generic} (HTTP ${res.status})`
              ));
              setLoading(false); 
              return;
            }

            if (data && data.error) {
              if (data.limitReason === 'word_limit_buy_more') { setWordCreditModalOpen(true); setLoading(false); return; }
              if (data.limitReason === 'pdf_limit_buy_more') { setCreditModalOpen(true); setLoading(false); return; }
              if (data.limitReason === 'text_limit_buy_more') { setTextCreditModalOpen(true); setLoading(false); return; }
              throw new Error(data.error);
            }

            setCorrectedFileBase64(data.fileResult);
            setCorrections(
              (data.corrections || []).filter(
                (c: any) => c.original?.trim() !== c.corrected?.trim()
              )
            );

            if (user && isPro && data.result) {
              await supabase.from('history' as any).insert({
                user_id: user.id, original_text: inputText, fixed_text: data.result, tone: tone,
              });
            }

            setOutputText((data.result || "").replace(/\r\n/g, "\n").replace(/([.!?])\s{2,}/g, "$1\n\n").trim());
            setFileName(data.fileName);

            if (data.anonRemaining) {
              setAnonRemaining(data.anonRemaining);
              localStorage.setItem('anonRemaining', JSON.stringify(data.anonRemaining));
            }
            if (!isPro) {
              setWordLimitReached(true);
              localStorage.setItem('freeWordUsed', 'true');
            }
            setCount(prev => prev + 1);
            toast.success(language === 'bg' ? "Word файлът е коригиран успешно!" : "The Word file has been corrected successfully!");
            setLoading(false);

          } catch (err: any) {
            toast.error(err.message || "An error occurred during translation.");
            setLoading(false);
          }
        };
      } else {
        const res = await fetch('https://qpfrckcumebcvwljdxfw.supabase.co/functions/v1/fix-text', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ text: inputText, tone: tone, isFile: pdfLoaded, fileName: pdfLoaded ? 'document.pdf' : undefined, fingerprint })
        });
        const data = await res.json();
        
        if (!res.ok) {
          if (res.status === 429 || (data.error && data.error.toLowerCase().includes('limit'))) {
            if (!user) {
              setAnonRemaining({ text: 0, word: 0 });
              localStorage.setItem('anonRemaining', JSON.stringify({ text: 0, word: 0 }));
              const resetTime = data.resetAt || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
              setAnonResetAt(resetTime);
              localStorage.setItem('anonResetAt', resetTime);
              setAnonLimitModalOpen(true); 
              setLoading(false); 
              return;
            }
          }
          
          if (data.limitReason === 'word_limit_buy_more') { setWordCreditModalOpen(true); setLoading(false); return; }
          if (data.limitReason === 'pdf_limit_buy_more') { setCreditModalOpen(true); setLoading(false); return; }
          if (data.limitReason === 'text_limit_buy_more') { setTextCreditModalOpen(true); setLoading(false); return; }
          if (data.limitReason === 'daily_word_limit') {
            setFreeWordUsed(true);
            setWordLimitReached(true);
            localStorage.setItem('freeWordUsed', 'true');
            setWordModalOpen(true);
            setLoading(false);
            return;
          }
          
          toast.error(data.error || (
            res.status === 401 || res.status === 403 ? t.errors.unauthorized
            : res.status === 429 ? t.errors.limitReached
            : `${t.errors.generic} (HTTP ${res.status})`
          )); 
          setLoading(false); 
          return;
        }

        if (data && data.error) {
          if (data.limitReason === 'word_limit_buy_more') { setWordCreditModalOpen(true); setLoading(false); return; }
          if (data.limitReason === 'pdf_limit_buy_more') { setCreditModalOpen(true); setLoading(false); return; }
          if (data.limitReason === 'text_limit_buy_more') { setTextCreditModalOpen(true); setLoading(false); return; }
          throw new Error(data.error);
        }

        setOutputText((data.result || "").replace(/\r\n/g, "\n").replace(/([.!?])\s{2,}/g, "$1\n\n").trim());
        setCorrections(
          (data.corrections || []).filter(
            (c: any) => c.original?.trim() !== c.corrected?.trim()
          )
        );

        if (data.anonRemaining) {
          setAnonRemaining(data.anonRemaining);
          localStorage.setItem('anonRemaining', JSON.stringify(data.anonRemaining));
        }

        if (user && isPro && data.result) {
          await supabase.from('history' as any).insert({
            user_id: user.id, original_text: inputText, fixed_text: data.result, tone: tone,
          });
        }
        
        setCount(prev => prev + 1);
        toast.success(language === 'bg' ? "Текстът е коригиран успешно!" : "Text successfully polished!");
        setLoading(false);
      }
    } catch (error: any) {
      console.error(error);
      toast.error("Mistake: " + error.message);
      setLoading(false);
    }
  };

  const handleClear = () => {
    setPdfLoaded(false); setInputText(""); setOutputText(""); setDocx(null);
    setCorrectedFileBase64(null); setFileName(""); setCorrections([]);
    if (docxInputRef.current) docxInputRef.current.value = "";
    if (pdfInputRef.current) pdfInputRef.current.value = "";
    toast.success(language === 'bg' ? "Изчистено!" : "Cleared!");
  };

  const handleCopy = () => { navigator.clipboard.writeText(outputText); toast.success("Copied!"); };

  const handleListen = () => {
    if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); }
    else {
      const utt = new SpeechSynthesisUtterance(outputText);
      utt.lang = "bg-BG";
      const voices = window.speechSynthesis.getVoices();
      const bgVoices = voices.filter(v => v.lang.includes('bg'));
      let bestVoice = bgVoices.find(v => v.name.includes('Google') || v.name.includes('Premium'));
      if (!bestVoice && bgVoices.length > 0) bestVoice = bgVoices[0];
      if (bestVoice) utt.voice = bestVoice;
      utt.rate = 0.9; utt.pitch = 0.85; utt.volume = 1.0;
      utt.onend = () => setSpeaking(false);
      utt.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utt);
    }
  };

  const goToPricing = () => document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" });

  const handleExportTxt = () => {
    const element = document.createElement("a");
    element.href = URL.createObjectURL(new Blob([outputText], {type: 'text/plain'}));
    element.download = "fixed_text.txt";
    element.click();
  };

  const handleDocxClick = () => docxInputRef.current?.click();
  const handlePdfClick = () => { if (!isPro) { setPdfModalOpen(true); return; } pdfInputRef.current?.click(); };
  const handleUploadClick = (e: React.MouseEvent) => {
  if (!isPro && !!user && (freeWordUsed || wordLimitReached)) { 
    e.preventDefault(); 
    setWordModalOpen(true); 
    return; 
  }
  handleDocxClick();
};

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const arrayBuffer = e.target?.result as ArrayBuffer;
        const res = await mammoth.extractRawText({ arrayBuffer });
        setInputText(res.value);
        const zip = new JSZip();
        const loadedZip = await zip.loadAsync(arrayBuffer);
        const xmlContent = await loadedZip.file("word/document.xml")?.async("string");
        if (xmlContent) {
          const { slots } = extractRuns(xmlContent);
          setOriginalSlots(slots);
          setDocx({ zip: loadedZip, documentXml: xmlContent, fileName: file.name.replace(".docx", "") });
        } else {
          setDocx({ fileName: file.name.replace(".docx", "") });
        }
        setTone("Standard");
        toast.success(language === 'bg' ? "Word файлът е зареден с форматиране!" : "Word file loaded with formatting!");
      } catch (error) {
        toast.error("Error occurred while reading the Word file.");
      } finally { setUploading(false); }
    };
    reader.readAsArrayBuffer(file);
  };

  const handlePdfChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async (e: any) => {
      try {
        const pdf = await pdfjsLib.getDocument({ data: e.target.result }).promise;
        let text = "";
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const content = await page.getTextContent();
          let lastY: number | null = null;
          for (const item of content.items as any[]) {
            if (lastY !== null && Math.abs(item.transform[5] - lastY) > 5) text += "\n";
            text += item.str + " ";
            lastY = item.transform[5];
          }
          text += "\n";
        }
        const meaninglessChars = (text.match(/[<>=@;]/g) || []).length;
        const totalChars = text.replace(/\s/g, "").length;
        const isScanned = totalChars > 0 && meaninglessChars / totalChars > 0.1;
        setInputText(isScanned ? "" : text);
        if (isScanned) {
          toast.error("❌ This PDF is scanned or image-based and cannot be read.", { duration: 6000 });
          return;
        }
        setTone("Standard"); setPdfLoaded(true); toast.success("PDF loaded!");
      } catch (err: any) {
        toast.error("PDF error: " + err?.message);
      } finally { setUploading(false); }
    };
    reader.readAsArrayBuffer(file);
  };
  
  useEffect(() => {
  const resetAt = localStorage.getItem('anonResetAt');
  if (!resetAt || new Date() > new Date(resetAt)) {
    localStorage.removeItem('freeWordUsed');
    localStorage.removeItem('anonRemaining');
    localStorage.removeItem('anonResetAt');
    setFreeWordUsed(false);
    setWordLimitReached(false);
  }
}, []);

  useEffect(() => {
    if (user) {
      const fetchCredits = async () => {
        const { data }: any = await supabase.from('user_credits' as any).select('credits').eq('user_id', user.id).single();
        if (data) setCount(5 - data.credits);
        setIsChecking(false);
      };
      fetchCredits();
    } else { setIsChecking(false); }
  }, [user]);

  const handleDownloadWord = async () => {
    if (!correctedFileBase64) { toast.error("Document is not ready yet."); return; }
    try {
      const byteCharacters = atob(correctedFileBase64);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) byteNumbers[i] = byteCharacters.charCodeAt(i);
      const blob = new Blob([new Uint8Array(byteNumbers)], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = fileName || "corrected_document.docx";
      link.click();
      toast.success("Download started...");
      if (!isPro) { localStorage.setItem("freeWordUsed", "true"); setFreeWordUsed(true); }
    } catch (err) { toast.error("An error occurred during the download."); }
  };

 const handleDownloadPdf = async () => {
    if (!outputText) { toast.error("No corrected text to download."); return; }
    if (pdfLoaded) {
      const confirmed = window.confirm(t.editor.pdfWarning);
      if (!confirmed) return;
  }
    try {
      toast.info("Preparing PDF...");
      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const fontUrl = "https://fonts.gstatic.com/s/notosans/v36/o-0IIpQlx3QUlC5A4PNb4j5Ba_2c7A.ttf";
      const fontResponse = await fetch(fontUrl);
      if (!fontResponse.ok) throw new Error("Font could not be loaded.");
      const fontBuffer = await fontResponse.arrayBuffer();
      const fontBase64 = btoa(new Uint8Array(fontBuffer).reduce((data, byte) => data + String.fromCharCode(byte), ""));
      doc.addFileToVFS("NotoSans-Regular.ttf", fontBase64);
      doc.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
      doc.setFont("NotoSans"); doc.setFontSize(11);
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 20; const maxWidth = pageWidth - margin * 2;
      const pageHeight = doc.internal.pageSize.getHeight();
      const lineHeight = 7; let y = 25;
      for (const line of outputText.split("\n")) {
        if (line.trim() === "") { y += lineHeight * 0.5; continue; }
        const wrapped = doc.splitTextToSize(line.trim(), maxWidth);
        for (const wLine of wrapped) {
          if (y + lineHeight > pageHeight - 15) { doc.addPage(); y = 25; }
          doc.text(wLine, margin, y); y += lineHeight;
        }
      }
      const safeName = fileName ? fileName.replace(/\.[^.]+$/, "") : "corrected_document";
      doc.save(`${safeName}.pdf`);
      toast.success("PDF downloaded!");
    } catch (err: any) { toast.error("PDF export failed: " + err.message); }
  };

  // Kredi satın alma — type parametreli
  const handleBuyCredits = async (type: 'extra_pdf_credits' | 'extra_text_credits' | 'extra_word_credits') => {
    setBuyingCredits(true);
    try {
      const { data, error } = await supabase.functions.invoke('buy-credits', { body: { type } });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      window.location.href = data.url;
    } catch (err: any) {
      toast.error('Something went wrong. Please try again.');
      setBuyingCredits(false);
    }
  };

  return (
    <section id="editor" className="container py-16 md:py-24">
      <div className="text-center mb-10">
        <h2 className="font-display text-3xl md:text-5xl font-bold tracking-tight mb-3">{t.editor.title}</h2>
        <p className="text-muted-foreground max-w-xl mx-auto">
  {t.editor.subtitle}
</p>
      </div>

      <div className="relative mx-auto max-w-4xl rounded-2xl border border-border bg-gradient-card p-4 md:p-6 shadow-card-premium backdrop-blur">

        <div className="mb-5 flex items-center gap-2 w-full">
          <button
            type="button"
            onClick={async () => {
              if (isPro) {
                const { data: historyData } = await supabase.from('history' as any).select('*').eq('user_id', user!.id).order('created_at', { ascending: false }).limit(20);
                if (historyData) setHistory(historyData);
                setHistoryDrawerOpen(true);
                return;
              }
              setHistoryModalOpen(true);
            }}
            aria-label={isPro ? "Open history" : "History — Pro feature"}
            className="shrink-0 inline-flex items-center gap-1 rounded-full border border-border/60 bg-background/60 px-2 py-1 text-muted-foreground/70 hover:text-primary hover:border-primary/40 hover:bg-background/80 transition-smooth backdrop-blur"
          >
            <History className="h-4 w-4" />
            {!isPro && <Lock className="h-3 w-3" />}
          </button>
          {false && <div />}
        </div>

        {/* INPUT */}
        <div>
          <div className="mb-3 flex flex-row flex-wrap items-center justify-end gap-2">
            <button
  onClick={handleUploadClick}
  disabled={uploading || (!isPro && !!user && (freeWordUsed || wordLimitReached)) || (!user && anonRemaining?.word === 0)}
  className={`inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium transition-smooth backdrop-blur
    ${(!isPro && !!user && (freeWordUsed || wordLimitReached)) || (!user && anonRemaining?.word === 0)
      ? 'bg-secondary/40 text-muted-foreground/50 cursor-not-allowed opacity-60'
      : 'bg-secondary/80 text-muted-foreground hover:text-foreground hover:bg-secondary'
    } disabled:cursor-not-allowed`}
>
  <Upload className="h-3.5 w-3.5" />
  {uploading ? t.common.processing : "Upload .docx"}
  {((!isPro && !!user && (freeWordUsed || wordLimitReached)) || (!user && anonRemaining?.word === 0)) && <Lock className="ml-1 h-3 w-3 text-primary/80" />}
</button>
            <button onClick={handlePdfClick} disabled={uploading}
              className="relative inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/80 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed transition-smooth backdrop-blur">
              <FileType2 className="h-3.5 w-3.5" />
              {uploading ? t.editor.reading : "Upload .pdf"}
              {!isPro && <Lock className="h-3 w-3 text-primary/80" />}
            </button>
            <button onClick={handleClear} disabled={!inputText && !outputText && !docx}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-transparent px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/60 disabled:opacity-40 disabled:cursor-not-allowed transition-smooth">
              <RotateCcw className="h-3.5 w-3.5" /> {t.buttons.clear}
            </button>
          </div>

          <input ref={docxInputRef} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={handleFileChange} className="hidden" />
          <input ref={pdfInputRef} type="file" accept=".pdf,application/pdf" onChange={handlePdfChange} className="hidden" />

          <div className="relative">
            <label className="absolute -top-2 left-4 px-2 bg-card text-[11px] uppercase tracking-wider text-muted-foreground font-semibold z-10">{t.labels.yourText}</label>
            <textarea value={inputText} onChange={(e) => setInputText(e.target.value)}
              placeholder={t.editor.placeholder}
              className="w-full min-h-[200px] md:min-h-[220px] rounded-xl bg-input/60 border border-border p-4 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 transition-smooth resize-y" />
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-xs">
            <div className="text-muted-foreground">
              {docx && (<>📄 {t.editor.loaded} <span className="text-foreground">{docx.fileName}.docx</span> — {t.editor.formattingPreserved}</>)}
            </div>
            <div className="inline-flex items-center gap-3 text-muted-foreground tabular-nums shrink-0">
              <span><span className="text-foreground font-semibold">{inputText.trim() ? inputText.trim().split(/\s+/).length : 0}</span> words</span>
              <span className="opacity-40">•</span>
              <span><span className="text-foreground font-semibold">{inputText.length}</span> chars</span>
            </div>
          </div>
        </div>

        {/* ACTION */}
        <div className="flex flex-col items-center gap-3 my-5">
  <Button variant="emerald" size="lg"
    disabled={loading || (!limitReached && !hasInput) || (!isPro && !!docx && (freeWordUsed || wordLimitReached))}
    onClick={() => {
      if (!isPro && docx && (freeWordUsed || wordLimitReached)) { setWordModalOpen(true); return; }
      if (limitReached) { goToPricing(); return; }
      handleFix();
    }}
    className={`min-w-[220px] transition-all duration-300 ${isChecking ? "opacity-70 cursor-wait" : "opacity-100"}`}>
    {!isChecking && !loading && !limitReached && <Wand2 className="mr-2 h-4 w-4" />}
    {!isChecking && limitReached && <Rocket className="mr-2 h-4 w-4" />}
    {buttonLabel}
  </Button>
          <p className="text-xs text-muted-foreground">
  {isChecking ? t.editor.checkingCredits
    : !user
      ? anonRemaining !== null
        ? `${anonRemaining.text} ${t.editor.freeChecksLeft}`
        : t.editor.noAccountNeeded
      : limitReached ? t.editor.usedAllChecks
      : isPro ? "" : `${remaining} ${t.editor.checksLeft}`}
</p>
        </div>

        {/* OUTPUT */}
        <div className="relative">
          <label className="absolute -top-2 left-4 px-2 bg-card text-[11px] uppercase tracking-wider text-muted-foreground font-semibold z-10">{t.labels.perfectVersion}</label>
          <button onClick={handleCopy} disabled={!outputText}
            className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/80 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed transition-smooth backdrop-blur">
            <Copy className="h-3.5 w-3.5" /> {t.buttons.copy}
          </button>
          <textarea value={outputText} readOnly
            placeholder={t.editor.outputPlaceholder}
            className="w-full min-h-[200px] md:min-h-[220px] rounded-xl bg-input/40 border border-border p-4 pr-20 text-foreground resize-y" />

          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button disabled={!outputText}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/80 px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed transition-smooth backdrop-blur">
                  <Download className="h-3.5 w-3.5" /> {t.buttons.export} <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44 bg-popover border-border">
                <DropdownMenuItem onClick={handleExportTxt} className="cursor-pointer">
                  <FileText className="mr-2 h-4 w-4" /> Download .txt
                </DropdownMenuItem>
                <DropdownMenuItem onClick={(e) => { if (!isPro) { e.preventDefault(); setPdfModalOpen(true); return; } handleDownloadPdf(); }} className="cursor-pointer">
                  <FileDown className="mr-2 h-4 w-4" /> Download .pdf
                  {!isPro && <Lock className="ml-auto h-3 w-3 text-primary/80" />}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* CORRECTIONS */}
        {outputText && (
          <div className="mt-6 rounded-xl border border-border bg-background/50 p-4 md:p-5 backdrop-blur animate-fade-in-up">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-emerald shadow-emerald">
                  <Sparkles className="h-4 w-4 text-primary-foreground" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold leading-tight">{t.labels.corrections}</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {corrections.length > 0 ? `${corrections.length} change${corrections.length === 1 ? "" : "s"} applied` : "No issues found"}
                  </p>
                </div>
              </div>
              {corrections.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
                  <CheckCircle2 className="h-3 w-3" /> {corrections.length}
                </span>
              )}
            </div>
            {corrections.length === 0 ? (
              <div className="flex items-center gap-3 rounded-lg border border-dashed border-border bg-secondary/30 p-4 text-sm text-muted-foreground">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" /> Your text looks great — no corrections needed.
              </div>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {corrections.map((c, i) => (
                  <li key={`${i}-${c.original}`} className="group rounded-xl border border-border bg-card/80 p-3.5 shadow-sm transition-smooth hover:border-primary/40 hover:shadow-emerald">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="rounded-md bg-destructive/10 px-2 py-0.5 font-medium text-destructive line-through decoration-destructive/60">{c.original}</span>
                      <span className="text-muted-foreground">→</span>
                      <span className="rounded-md bg-primary/10 px-2 py-0.5 font-semibold text-primary">{c.corrected}</span>
                    </div>
                    <p className="mt-2 flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <Sparkles className="h-3 w-3 text-primary/70" /> {c.reason}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* DOWNLOAD */}
        <div className="flex flex-col items-center gap-2 mt-5 w-full">
          <Button variant="outline" size="lg" disabled={!outputText}
            onClick={correctedFileBase64 ? handleDownloadWord : handleDownloadPdf}
            className="w-full sm:w-auto px-4 text-sm sm:text-base flex items-center justify-center">
            <FileText className="mr-2 h-4 w-4 shrink-0" />
            <span className="truncate">{t.editor.downloadCorrected}</span>
            <ChevronDown className="ml-2 h-4 w-4 opacity-70 shrink-0" />
          </Button>
          <span className="text-[11px] text-muted-foreground text-center">{t.editor.supportsFormats}</span>
        </div>
        {!docx && outputText && (
          <p className="mt-3 text-center text-xs text-muted-foreground px-4">
            Upload a .docx file to download a corrected Word document with original formatting preserved.
          </p>
        )}
      </div>

      <HistoryDrawer open={historyDrawerOpen} onOpenChange={setHistoryDrawerOpen} history={history}
        onSelect={(item) => { setInputText(item.original_text); setOutputText(item.fixed_text); setTone(item.tone || "Standard"); }} />

      {/* History modal */}
      <Dialog open={historyModalOpen} onOpenChange={setHistoryModalOpen}>
        <DialogContent className="sm:max-w-md border-primary/30 bg-gradient-card shadow-emerald backdrop-blur">
          <DialogHeader>
            <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-emerald shadow-emerald"><History className="h-7 w-7 text-primary-foreground" /></div>
            <DialogTitle className="text-center font-display text-2xl">{t.editor.historyTitle} <span className="text-gradient-emerald">{t.editor.historyAccent}</span></DialogTitle>
            <DialogDescription className="text-center">{t.editor.historyDesc}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:flex-col sm:space-x-0 gap-2">
            <Button variant="emerald" size="lg" className="w-full" onClick={() => { setHistoryModalOpen(false); goToPricing(); }}><Sparkles className="h-4 w-4" />{t.editor.getProNow}</Button>
            <button type="button" onClick={() => setHistoryModalOpen(false)} className="text-xs text-muted-foreground hover:text-foreground transition-smooth">{t.editor.maybeLater}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PDF Pro modal */}
      <Dialog open={pdfModalOpen} onOpenChange={setPdfModalOpen}>
        <DialogContent className="sm:max-w-md border-primary/30 bg-gradient-card shadow-emerald backdrop-blur">
          <DialogHeader>
            <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-emerald shadow-emerald"><FileType2 className="h-7 w-7 text-primary-foreground" /></div>
            <DialogTitle className="text-center font-display text-2xl">{t.editor.pdfProTitle} <span className="text-gradient-emerald">{t.editor.pdfProAccent}</span></DialogTitle>
            <DialogDescription className="text-center">{t.editor.pdfProDesc}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:flex-col sm:space-x-0 gap-2">
            <Button variant="emerald" size="lg" className="w-full" onClick={() => { setPdfModalOpen(false); goToPricing(); }}><Sparkles className="h-4 w-4" />{t.editor.getProNow}</Button>
            <button type="button" onClick={() => setPdfModalOpen(false)} className="text-xs text-muted-foreground hover:text-foreground transition-smooth">{t.editor.maybeLater}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Word Pro modal */}
      <Dialog open={wordModalOpen} onOpenChange={setWordModalOpen}>
        <DialogContent className="sm:max-w-md border-primary/30 bg-gradient-card shadow-emerald backdrop-blur">
          <DialogHeader>
            <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-emerald shadow-emerald"><Upload className="h-7 w-7 text-primary-foreground" /></div>
            <DialogTitle className="text-center font-display text-2xl">Word Upload is a <span className="text-gradient-emerald">Pro Feature</span></DialogTitle>
            <DialogDescription className="text-center">You've used your 1 free Word document translation! Upgrade to Pro to unlock unlimited Word & PDF processing with perfect formatting preserved.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:flex-col sm:space-x-0 gap-2 mt-4">
            <Button variant="emerald" size="lg" className="w-full" onClick={() => { setWordModalOpen(false); goToPricing(); }}><Sparkles className="h-4 w-4 mr-2" /> Get Pro Now</Button>
            <button type="button" onClick={() => setWordModalOpen(false)} className="text-xs text-muted-foreground hover:text-foreground transition-smooth mt-2">Maybe later</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PDF Limit modal */}
      <Dialog open={creditModalOpen} onOpenChange={setCreditModalOpen}>
        <DialogContent className="sm:max-w-md border-primary/30 bg-gradient-card shadow-emerald backdrop-blur">
          <DialogHeader>
            <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-emerald shadow-emerald"><FileDown className="h-7 w-7 text-primary-foreground" /></div>
            <DialogTitle className="text-center font-display text-2xl">PDF Limit <span className="text-gradient-emerald">Reached</span></DialogTitle>
            <DialogDescription className="text-center">
              You've used all 15 monthly PDF credits. Get <span className="font-semibold text-foreground">20 extra PDF credits</span> for only <span className="font-semibold text-foreground">€3.99</span> — one-time payment.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:flex-col sm:space-x-0 gap-2">
            <Button variant="emerald" size="lg" className="w-full" disabled={buyingCredits} onClick={() => handleBuyCredits('extra_pdf_credits')}>
              {buyingCredits ? <span className="flex items-center gap-2"><svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>Redirecting...</span>
              : <><Sparkles className="h-4 w-4 mr-2" />Buy 20 PDF Credits — €3.99</>}
            </Button>
            <button type="button" onClick={() => setCreditModalOpen(false)} className="text-xs text-muted-foreground hover:text-foreground transition-smooth">Maybe later</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Text Limit modal */}
      <Dialog open={textCreditModalOpen} onOpenChange={setTextCreditModalOpen}>
        <DialogContent className="sm:max-w-md border-primary/30 bg-gradient-card shadow-emerald backdrop-blur">
          <DialogHeader>
            <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-emerald shadow-emerald"><Sparkles className="h-7 w-7 text-primary-foreground" /></div>
            <DialogTitle className="text-center font-display text-2xl">Text Limit <span className="text-gradient-emerald">Reached</span></DialogTitle>
            <DialogDescription className="text-center">
              You've used all 200 monthly text corrections. Get <span className="font-semibold text-foreground">100 extra text credits</span> for only <span className="font-semibold text-foreground">€1.99</span> — one-time payment.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:flex-col sm:space-x-0 gap-2">
            <Button variant="emerald" size="lg" className="w-full" disabled={buyingCredits} onClick={() => handleBuyCredits('extra_text_credits')}>
              {buyingCredits ? <span className="flex items-center gap-2"><svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>Redirecting...</span>
              : <><Sparkles className="h-4 w-4 mr-2" />Buy 100 Text Credits — €1.99</>}
            </Button>
            <button type="button" onClick={() => setTextCreditModalOpen(false)} className="text-xs text-muted-foreground hover:text-foreground transition-smooth">Maybe later</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Word Limit modal */}
      <Dialog open={wordCreditModalOpen} onOpenChange={setWordCreditModalOpen}>
        <DialogContent className="sm:max-w-md border-primary/30 bg-gradient-card shadow-emerald backdrop-blur">
          <DialogHeader>
            <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-emerald shadow-emerald"><FileText className="h-7 w-7 text-primary-foreground" /></div>
            <DialogTitle className="text-center font-display text-2xl">Word Limit <span className="text-gradient-emerald">Reached</span></DialogTitle>
            <DialogDescription className="text-center">
              You've used all 50 monthly Word file credits. Get <span className="font-semibold text-foreground">25 extra Word credits</span> for only <span className="font-semibold text-foreground">€2.99</span> — one-time payment.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:flex-col sm:space-x-0 gap-2">
            <Button variant="emerald" size="lg" className="w-full" disabled={buyingCredits} onClick={() => handleBuyCredits('extra_word_credits')}>
              {buyingCredits ? <span className="flex items-center gap-2"><svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>Redirecting...</span>
              : <><Sparkles className="h-4 w-4 mr-2" />Buy 25 Word Credits — €2.99</>}
            </Button>
            <button type="button" onClick={() => setWordCreditModalOpen(false)} className="text-xs text-muted-foreground hover:text-foreground transition-smooth">Maybe later</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Anonim kullanıcı limit modal */}
      <Dialog open={anonLimitModalOpen} onOpenChange={setAnonLimitModalOpen}>
        <DialogContent className="sm:max-w-md border-primary/30 bg-gradient-card shadow-emerald backdrop-blur">
          <DialogHeader>
            <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-emerald shadow-emerald">
              <Rocket className="h-7 w-7 text-primary-foreground" />
            </div>
            <DialogTitle className="text-center font-display text-2xl">
              Daily Limit <span className="text-gradient-emerald">Reached</span>
            </DialogTitle>
            <DialogDescription className="text-center">
              You've used your free daily checks. Create a free account to get{" "}
              <span className="font-semibold text-foreground">5 checks per day</span> and{" "}
              <span className="font-semibold text-foreground">1 Word file</span> — completely free.
              {anonResetAt && (
                <span className="block mt-2 text-xs text-muted-foreground">
                  Or wait until your limit resets in 24 hours.
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:flex-col sm:space-x-0 gap-2">
            <Button
              variant="emerald"
              size="lg"
              className="w-full"
              onClick={() => { setAnonLimitModalOpen(false); navigate("/register"); }}
            >
              <Sparkles className="h-4 w-4 mr-2" />
              Create Free Account
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              onClick={() => { setAnonLimitModalOpen(false); navigate("/login"); }}
            >
              Sign In
            </Button>
            <button
              type="button"
              onClick={() => setAnonLimitModalOpen(false)}
              className="text-xs text-muted-foreground hover:text-foreground transition-smooth"
            >
              Maybe later
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </section>
  );
};

export default Editor;
