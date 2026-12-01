"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Link2,
  FileText,
  Image as ImageIcon,
  Send,
  Loader2,
  AlertCircle,
  UploadCloud,
  X,
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  ThumbsUp,
  ExternalLink,
  CopyCheck,
} from "lucide-react";
import Link from "next/link";
import { CommunitySupportButton } from "@/components/claims/CommunitySupportButton";

const PRESET_CLAIMS = [
  {
    label: "ECI Voter ID Myth (English)",
    lang: "en",
    text: "ECI has announced that citizens without physical voter ID cards cannot vote under any circumstances in the upcoming general elections.",
  },
  {
    label: "EVM Battery Pre-Set Claim (English)",
    lang: "en",
    text: "Viral social media posts claim that EVMs showing 99% battery charge contain pre-loaded votes while only 74% battery EVMs are fair.",
  },
  {
    label: "Postal Ballot Recount Rule (English)",
    lang: "en",
    text: "A viral claim states that all EVMs with VVPAT slips are automatically recounted at 100% of polling booths by default under ECI rules.",
  },
];

// ---------------------------------------------------------------------------
// Election-relevance validation (frontend phase 1: keyword heuristic only).
// NOT a security control and NOT AI classification. The backend must
// re-validate in a later phase.
// Covers only the languages already supported by this page: English, Hindi, Punjabi.
// ---------------------------------------------------------------------------
const ELECTION_MESSAGE =
  "This content doesn't appear to be related to elections. Please submit election-related information, claims, news, or evidence only.";

// Latin-script terms (regex fragments, matched on word boundaries).
const ELECTION_TERMS_LATIN = [
  "elections?", "electoral", "electorate",
  "vot(?:e|es|ed|er|ers|ing)", "ballots?",
  "polling", "exit polls?", "opinion polls?",
  "evms?", "vvpats?", "eci", "election commission",
  "candidates?", "constituenc(?:y|ies)",
  "lok sabha", "vidhan sabha", "rajya sabha",
  "manifestos?", "returning officer", "model code of conduct",
  "nomination papers?", "epic card", "political parties", "political party",
];

// Hindi + Punjabi terms (substring match; \b does not work for these scripts).
const ELECTION_TERMS_NATIVE = [
  // Hindi
  "चुनाव", "मतदान", "मतदाता", "वोट", "ईवीएम", "निर्वाचन", "उम्मीदवार",
  "प्रत्याशी", "मतगणना", "लोकसभा", "विधानसभा", "राज्यसभा", "घोषणापत्र", "नामांकन",
  // Punjabi
  "ਚੋਣ", "ਵੋਟ", "ਮਤਦਾਨ", "ਮਤਦਾਤਾ", "ਉਮੀਦਵਾਰ", "ਈਵੀਐਮ", "ਲੋਕ ਸਭਾ", "ਵਿਧਾਨ ਸਭਾ", "ਪੋਲਿੰਗ", "ਹਲਕਾ",
].map((t) => t.normalize("NFC"));

const ELECTION_LATIN_RE = new RegExp(
  `(?:^|[^a-z0-9])(?:${ELECTION_TERMS_LATIN.join("|")})(?![a-z0-9])`,
  "i"
);
const ELECTION_NATIVE_RE = new RegExp(ELECTION_TERMS_NATIVE.join("|"));

// Official election sites (verify/extend this list for your project).
const ELECTION_DOMAIN_RE = /(^|\.)(eci\.gov\.in|ecisveep\.nic\.in)$/i;

const looksElectionRelated = (text) => {
  if (!text) return false;
  const normalized = text.normalize("NFC");
  return ELECTION_LATIN_RE.test(normalized) || ELECTION_NATIVE_RE.test(normalized);
};

// Returns an error message string, or null if the submission looks election-related.
const getElectionRelevanceError = ({ type, url, claimText, contextNotes, fileName }) => {
  if (type === "TEXT") {
    return looksElectionRelated(claimText) ? null : ELECTION_MESSAGE;
  }

  if (type === "LINK") {
    let signal = contextNotes || "";
    try {
      const parsed = new URL(url);
      if (ELECTION_DOMAIN_RE.test(parsed.hostname)) return null;
      signal += ` ${parsed.hostname} ${decodeURIComponent(parsed.pathname + parsed.search)}`;
    } catch {
      // Malformed encoding: fall back to the notes only.
    }
    return looksElectionRelated(signal)
      ? null
      : `${ELECTION_MESSAGE} If this link is election-related, add a short note below explaining how.`;
  }

  if (type === "IMAGE") {
    // The frontend cannot read image content, so we rely on the user's
    // description (and filename) as a weak signal.
    return looksElectionRelated(`${contextNotes || ""} ${fileName || ""}`)
      ? null
      : `${ELECTION_MESSAGE} For images, please add a short description below of the election-related claim or notice shown.`;
  }

  return null;
};

export default function SubmitPage() {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState("LINK");
  const [url, setUrl] = useState("");
  const [claimText, setClaimText] = useState("");
  const [contextNotes, setContextNotes] = useState("");
  const language = "en";

  // Image Upload State
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  // Form & Duplicate Discovery State
  const [loading, setLoading] = useState(false);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [duplicatePrompt, setDuplicatePrompt] = useState(null);
  const [linkingClaimId, setLinkingClaimId] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [submittedData, setSubmittedData] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    async function verifyCitizenAccess() {
      try {
        const res = await fetch("/api/auth/session");
        if (res.ok) {
          const session = await res.json();
          if (!session?.user) {
            router.replace("/login?callbackUrl=/submit");
            return;
          }
          if (session.user.role === "REVIEWER") {
            router.replace("/reviewer");
            return;
          }
        } else {
          router.replace("/login?callbackUrl=/submit");
          return;
        }
      } catch {
        router.replace("/login?callbackUrl=/submit");
        return;
      } finally {
        setCheckingAuth(false);
      }
    }
    verifyCitizenAccess();
  }, [router]);

  // Handle Drag & Drop
  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndProcessImage(e.dataTransfer.files[0]);
    }
  };

  const handleFileInputChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      validateAndProcessImage(e.target.files[0]);
    }
  };

  const validateAndProcessImage = (file) => {
    setErrorMessage(null);
    const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    const maxSize = 5 * 1024 * 1024; // 5 MB

    const isTypeValid =
      validTypes.includes(file.type.toLowerCase()) ||
      /\.(jpe?g|png|webp)$/i.test(file.name);

    if (!isTypeValid) {
      setErrorMessage("Unsupported image format. Allowed formats: JPG, JPEG, PNG, WEBP.");
      return;
    }

    if (file.size > maxSize) {
      setErrorMessage(
        `Image file is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Maximum allowed size is 5 MB.`
      );
      return;
    }

    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setImagePreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const removeImage = () => {
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage(null);

    // Client-side pre-validations
    if (activeTab === "LINK") {
      if (!url.trim()) {
        setErrorMessage("Please enter a valid URL to verify.");
        return;
      }
      try {
        const parsed = new URL(url.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          setErrorMessage("Only HTTP and HTTPS URLs are supported.");
          return;
        }
      } catch {
        setErrorMessage("Please enter a valid, well-formed URL.");
        return;
      }
    } else if (activeTab === "TEXT") {
      if (!claimText.trim() || claimText.trim().length < 5) {
        setErrorMessage("Claim text must be at least 5 characters long.");
        return;
      }
    } else if (activeTab === "IMAGE") {
      if (!imagePreview) {
        setErrorMessage("Please upload or drop an image (JPG, PNG, or WEBP) to verify.");
        return;
      }
    }

    // Election-relevance check (runs after format/size validations pass).
    // Returns early without touching any input state, so the user's
    // URL, text, notes, and uploaded image are preserved.
    const relevanceError = getElectionRelevanceError({
      type: activeTab,
      url: url.trim(),
      claimText,
      contextNotes: contextNotes.trim(),
      fileName: imageFile?.name,
    });
    if (relevanceError) {
      setErrorMessage(relevanceError);
      return;
    }

    const buildSubmissionText = () => {
      if (activeTab === "LINK") return contextNotes.trim() || null;
      if (activeTab === "TEXT") {
        return contextNotes.trim()
          ? `${claimText.trim()}\n\nAdditional Context: ${contextNotes.trim()}`
          : claimText.trim();
      }
      return contextNotes.trim() || null;
    };

    const probeText =
      activeTab === "TEXT"
        ? claimText.trim()
        : contextNotes.trim().length >= 10
        ? contextNotes.trim()
        : null;

    // Duplicate claim pre-screen for TEXT (and LINK with notes) before creating a new submission
    if (probeText && !duplicatePrompt) {
      setCheckingDuplicates(true);
      try {
        const dupRes = await fetch("/api/claims/check-duplicates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: activeTab,
            text: probeText,
            url: activeTab === "LINK" ? url.trim() : null,
          }),
        });
        const dupJson = await dupRes.json().catch(() => ({}));
        if (dupRes.status === 401) {
          router.push("/login?callbackUrl=/submit");
          return;
        }
        if (dupRes.ok && dupJson?.data) {
          if (dupJson.data.isElectionRelated === false) {
            setErrorMessage(dupJson.data.scopeReason || ELECTION_MESSAGE);
            setCheckingDuplicates(false);
            return;
          }
          if (
            (dupJson.data.matchOutcome === "HIGH_CONFIDENCE" ||
              dupJson.data.matchOutcome === "POSSIBLE") &&
            Array.isArray(dupJson.data.matches) &&
            dupJson.data.matches.length > 0
          ) {
            setDuplicatePrompt(dupJson.data);
            setCheckingDuplicates(false);
            return;
          }
        }
      } catch {
        // Proceed with normal submission if duplicate pre-screen encounters transient network error
      } finally {
        setCheckingDuplicates(false);
      }
    }

    await performDirectSubmission(buildSubmissionText());
  };

  const performDirectSubmission = async (finalRawText) => {
    setLoading(true);
    setErrorMessage(null);

    try {
      let res;
      if (activeTab === "IMAGE" && imageFile) {
        const formData = new FormData();
        formData.append("type", "IMAGE");
        formData.append("language", language);
        if (finalRawText) formData.append("rawText", finalRawText);
        formData.append("file", imageFile);

        res = await fetch("/api/submissions", {
          method: "POST",
          body: formData,
        });
      } else {
        const payload = {
          type: activeTab,
          url: activeTab === "LINK" ? url.trim() : null,
          rawText: finalRawText,
          imageUrl: activeTab === "IMAGE" ? imagePreview : null,
          language,
        };

        res = await fetch("/api/submissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 401) {
          router.push("/login?callbackUrl=/submit");
          return;
        }
        setErrorMessage(data?.error?.message || "Submission failed. Please check your inputs.");
        setLoading(false);
        return;
      }

      const submissionId = data?.data?.submissionId;
      setDuplicatePrompt(null);
      setSubmittedData({
        id: submissionId,
        linkedCanonical: null,
      });
      setLoading(false);
    } catch {
      setErrorMessage("Network error: failed to submit. Please check your connection.");
      setLoading(false);
    }
  };

  const handleLinkToExistingClaim = async (match) => {
    setLinkingClaimId(match.claimId);
    setErrorMessage(null);
    const finalRawText =
      activeTab === "TEXT"
        ? contextNotes.trim()
          ? `${claimText.trim()}\n\nAdditional Context: ${contextNotes.trim()}`
          : claimText.trim()
        : contextNotes.trim() || null;

    try {
      const res = await fetch("/api/submissions/link-duplicate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: activeTab,
          rawText: finalRawText,
          url: activeTab === "LINK" ? url.trim() : null,
          language,
          canonicalClaimId: match.claimId,
          similarityScore: match.similarityScore,
          matchType: match.matchType === "HIGH_CONFIDENCE" ? "HIGH_CONFIDENCE" : "POSSIBLE",
          matchReason: match.matchExplanation,
          alsoSupport: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(json?.error?.message || "Failed to link submission to existing claim.");
        setLinkingClaimId(null);
        return;
      }

      setDuplicatePrompt(null);
      setSubmittedData({
        id: json.data.submissionId,
        linkedCanonical: {
          ...json.data.canonicalClaim,
          supportCount: json.data.supportCount,
          userSupported: json.data.userSupported,
        },
      });
    } catch {
      setErrorMessage("Network error while linking duplicate submission.");
    } finally {
      setLinkingClaimId(null);
    }
  };

  if (checkingAuth) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-16 space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-[#A3D995]" />
        <p className="text-xs text-[#B9BBAF] font-mono">Verifying Citizen Submitter authorization...</p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-8 text-[#F1F0E8]">
      {/* Header */}
      <div className="space-y-2 border-b border-[#454D3E] pb-6 text-center sm:text-left">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#252A24] text-xs font-semibold text-[#A3D995] border border-[#454D3E]">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>English Verification Intake</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F1F0E8]">
          Submit Election Information
        </h1>
        <p className="text-sm text-[#F1F0E8]/90 leading-relaxed">
          Submit online news links, viral text claims, or election flyers for atomic claim extraction,
          cross-source evidence grounding, and accredited fact-checker review.
        </p>
      </div>

      {/* Confirmation State if just submitted */}
      {submittedData ? (
        <div className="bg-[#252A24] border border-[#454D3E] rounded-xl p-8 text-center space-y-5 shadow-md">
          <div className="w-14 h-14 rounded-full bg-[#1E2E1C] border border-[#375231] text-[#A3D995] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-[#F1F0E8]">
              {submittedData.linkedCanonical
                ? "Submission Linked & Supported (+1)"
                : "Information Submitted Successfully"}
            </h2>
            <p className="text-sm text-[#B9BBAF] max-w-md mx-auto">
              {submittedData.linkedCanonical
                ? "Your submission has been linked to the existing canonical election claim without creating a duplicate verification run, preserving your submission history."
                : "Your submission has been received and queued into the AI verification pipeline for fact extraction and evidence grounding."}
            </p>
            <div className="inline-block mt-2 px-3 py-1 rounded bg-[#1C211C] text-xs font-mono text-[#A3D995] border border-[#454D3E]">
              Reference ID: {submittedData.id}
            </div>
          </div>

          {submittedData.linkedCanonical && (
            <div className="text-left max-w-xl mx-auto p-4 rounded-xl bg-[#1C211C] border border-[#454D3E] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-mono uppercase text-[#A3D995]">
                  Canonical Claim • {submittedData.linkedCanonical.finalVerdict || submittedData.linkedCanonical.aiVerdict}
                </span>
                {submittedData.linkedCanonical.finalVerdict && (
                  <Link
                    href={`/claims/${submittedData.linkedCanonical.id}`}
                    className="text-xs text-[#A3D995] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Open Verified Report</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>
              <p className="text-xs font-semibold text-[#F1F0E8]">
                "{submittedData.linkedCanonical.text}"
              </p>
              <CommunitySupportButton
                claimId={submittedData.linkedCanonical.id}
                initialSupportCount={submittedData.linkedCanonical.supportCount || 0}
                initialUserSupported={Boolean(submittedData.linkedCanonical.userSupported)}
              />
            </div>
          )}

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => router.push(`/result/${submittedData.id}`)}
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold transition-colors cursor-pointer shadow-xs"
            >
              View Verification Status
            </button>
            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg border border-[#454D3E] bg-[#1C211C] hover:bg-[#2D332C] text-[#F1F0E8] text-sm font-semibold transition-colors cursor-pointer"
            >
              Return to Submitter Dashboard
            </button>
            <button
              type="button"
              onClick={() => {
                setSubmittedData(null);
                setUrl("");
                setClaimText("");
                setContextNotes("");
                setImageFile(null);
                setImagePreview(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="w-full sm:w-auto px-4 py-2 text-xs text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer"
            >
              Submit Another Claim
            </button>
          </div>
        </div>
      ) : (
        /* Main Form Card */
        <div className="bg-[#252A24] border border-[#454D3E] rounded-xl p-6 sm:p-8 shadow-md space-y-6">
          {/* Navigation Tabs: LINK, TEXT, IMAGE */}
          <div className="grid grid-cols-3 gap-2 p-1 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <button
              type="button"
              onClick={() => {
                setActiveTab("LINK");
                setErrorMessage(null);
              }}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "LINK"
                  ? "bg-[#788766] text-[#F1F0E8] shadow-xs"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24]"
              }`}
            >
              <Link2 className="w-4 h-4" />
              <span>Public Link</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("TEXT");
                setErrorMessage(null);
              }}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "TEXT"
                  ? "bg-[#788766] text-[#F1F0E8] shadow-xs"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24]"
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Text Claim</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("IMAGE");
                setErrorMessage(null);
              }}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "IMAGE"
                  ? "bg-[#788766] text-[#F1F0E8] shadow-xs"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24]"
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              <span>Image / Flyer</span>
            </button>
          </div>

          {/* Error Alert */}
          {errorMessage && (
            <div className="p-3.5 rounded-lg bg-[#331C1C] border border-[#5E2B2B] text-[#F08C8C] text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#F08C8C] shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* TAB 1: LINK SUBMISSION */}
            {activeTab === "LINK" && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#F1F0E8] mb-1.5">
                    Public News or Social Media Article URL
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#B9BBAF]">
                      <Link2 className="w-4 h-4" />
                    </div>
                    <input
                      type="url"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      required
                      placeholder="https://example.com/election-news-article"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766]"
                    />
                  </div>
                  <p className="text-[11px] text-[#B9BBAF] mt-1">
                    Enforces strict SSRF protections: private ranges, loopback, and cloud metadata targets are rejected.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                    Additional Notes or Context (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={contextNotes}
                    onChange={(e) => setContextNotes(e.target.value)}
                    placeholder="Where did you see this link circulating? Any specific statement in question?"
                    className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766]"
                  />
                </div>
              </div>
            )}

            {/* TAB 2: TEXT SUBMISSION */}
            {activeTab === "TEXT" && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-[#F1F0E8]">
                      Claim Text or Viral Message
                    </label>
                    <span className="text-[11px] text-[#B9BBAF] font-mono">
                      {claimText.length} / 15,000 characters
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    value={claimText}
                    onChange={(e) => setClaimText(e.target.value)}
                    required
                    placeholder="Paste viral claim text or speech quote in English..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766] leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                    Additional Notes or Context (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={contextNotes}
                    onChange={(e) => setContextNotes(e.target.value)}
                    placeholder="Where did you see this claim circulating? (e.g. WhatsApp forward, Twitter/X post)"
                    className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766]"
                  />
                </div>

                {/* Sample Quick Preset Pills */}
                <div>
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-[#B9BBAF] block mb-2">
                    Sample Election Claims (Click to test):
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {PRESET_CLAIMS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setClaimText(preset.text);
                        }}
                        className="text-[11px] px-2.5 py-1 rounded-md bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-[#A3D995] font-medium transition-colors cursor-pointer text-left"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: IMAGE SUBMISSION */}
            {activeTab === "IMAGE" && (
              <div className="space-y-4">
                <label className="block text-xs font-semibold text-[#F1F0E8]">
                  Election Poster, WhatsApp Screenshot, or Candidate Notice
                </label>

                {!imagePreview ? (
                  <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
                      isDragging
                        ? "border-[#788766] bg-[#2D332C]"
                        : "border-[#454D3E] hover:border-[#788766] bg-[#1C211C]"
                    }`}
                  >
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileInputChange}
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      className="hidden"
                    />
                    <div className="w-12 h-12 rounded-full bg-[#252A24] border border-[#454D3E] flex items-center justify-center text-[#A3D995] mx-auto mb-3">
                      <UploadCloud className="w-6 h-6" />
                    </div>
                    <div className="text-xs font-semibold text-[#F1F0E8]">
                      Click to browse or drag and drop image here
                    </div>
                    <div className="text-[11px] text-[#B9BBAF] mt-1">
                      Supports JPG, JPEG, PNG, WEBP (Max size: 5 MB)
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#454D3E] bg-[#1C211C] p-4 space-y-3">
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileInputChange}
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      className="hidden"
                    />
                    <div className="relative max-h-72 overflow-hidden rounded-lg bg-black/40 flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imagePreview}
                        alt="Upload preview"
                        className="max-h-72 object-contain rounded"
                      />
                      <button
                        type="button"
                        onClick={removeImage}
                        className="absolute top-2 right-2 p-1.5 rounded-full bg-[#1C211C]/90 text-[#F1F0E8] hover:bg-[#331C1C] hover:text-[#F08C8C] transition-colors"
                        title="Remove image"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                      <div className="text-xs text-[#B9BBAF] truncate max-w-xs">
                        <span className="font-mono text-[#F1F0E8]">{imageFile?.name || "Uploaded Image"}</span>
                        {imageFile && (
                          <span className="ml-2 text-[11px]">
                            ({(imageFile.size / 1024).toFixed(0)} KB)
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#252A24] hover:bg-[#2D332C] text-[#F1F0E8] border border-[#454D3E] transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-[#A3D995]" />
                          <span>Replace Image</span>
                        </button>
                        <button
                          type="button"
                          onClick={removeImage}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#331C1C] hover:bg-[#482828] text-[#F08C8C] border border-[#5E2B2B] transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                    Image Context or Claim Summary (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={contextNotes}
                    onChange={(e) => setContextNotes(e.target.value)}
                    placeholder="Provide any additional context regarding who circulated this image or where..."
                    className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766]"
                  />
                </div>
              </div>
            )}

            {/* Fixed Language & Election-Only Scope Policy Notice */}
            <div className="border-t border-[#454D3E] pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-semibold text-[#F1F0E8] block">Verification Policy & Language</span>
                <span className="text-[11px] text-[#B9BBAF]">
                  Strict election-only verification in English. Off-topic text, links, or images are automatically rejected by the AI engine.
                </span>
              </div>
              <span className="px-3 py-1.5 rounded-lg text-xs font-semibold border bg-[#788766] text-[#F1F0E8] border-[#788766] self-start sm:self-auto shrink-0">
                English • Election-Only
              </span>
            </div>

            {/* Duplicate Match Discovery Panel */}
            {duplicatePrompt && (
              <div className="p-5 rounded-xl bg-[#1C211C] border border-[#788766] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#323830] pb-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <CopyCheck className="w-4 h-4 text-[#A3D995]" />
                      <h3 className="text-sm font-bold text-[#F1F0E8]">
                        {duplicatePrompt.matchOutcome === "HIGH_CONFIDENCE"
                          ? "High-Confidence Existing Claim Match Found"
                          : "Possible Matching Election Claims Found"}
                      </h3>
                    </div>
                    <p className="text-xs text-[#B9BBAF]">
                      {duplicatePrompt.matchOutcome === "HIGH_CONFIDENCE"
                        ? "This proposition closely matches an existing claim. Link & +1 support it to boost verification priority, or continue with a separate submission."
                        : "Inspect up to 3 candidate claims below. Select one if it is the exact same factual proposition, or submit separately."}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono px-2.5 py-1 rounded bg-[#252A24] border border-[#454D3E] text-[#E5A963] uppercase self-start">
                    {duplicatePrompt.matchOutcome === "HIGH_CONFIDENCE" ? "Strong Proposition Match" : "Needs User Confirmation"}
                  </span>
                </div>

                <div className="space-y-3">
                  {duplicatePrompt.matches.map((match) => (
                    <div
                      key={match.claimId}
                      className="p-4 rounded-lg bg-[#252A24] border border-[#454D3E] space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1E2E1C] text-[#A3D995] border border-[#375231] uppercase">
                            {match.publicationStatus}
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E] uppercase">
                            Verdict: {match.finalVerdict || match.aiVerdict}
                          </span>
                          {match.state && (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E]">
                              {match.state}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-[#B9BBAF]">
                          Match Heuristic: {Math.round(match.similarityScore * 100)}% (not proof of identity)
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm font-semibold text-[#F1F0E8]">
                        "{match.text}"
                      </p>

                      <p className="text-[11px] text-[#B9BBAF]">{match.matchExplanation}</p>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <CommunitySupportButton
                          claimId={match.claimId}
                          initialSupportCount={match.supportCount || 0}
                          initialUserSupported={Boolean(match.userSupported)}
                          compact
                        />

                        <div className="flex items-center gap-2 flex-wrap">
                          {match.finalVerdict && (
                            <Link
                              href={`/claims/${match.claimId}`}
                              target="_blank"
                              className="px-3 py-1.5 rounded-lg bg-[#1C211C] hover:bg-[#2E352D] border border-[#454D3E] text-xs text-[#B9BBAF] hover:text-[#F1F0E8] inline-flex items-center gap-1"
                            >
                              <span>Inspect Report</span>
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => handleLinkToExistingClaim(match)}
                            disabled={linkingClaimId !== null}
                            className="px-3.5 py-1.5 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {linkingClaimId === match.claimId ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Linking...</span>
                              </>
                            ) : (
                              <>
                                <ThumbsUp className="w-3.5 h-3.5" />
                                <span>Link &amp; +1 Support This Claim</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#323830]">
                  <span className="text-[11px] text-[#B9BBAF]">
                    None of these describe your exact claim?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDuplicatePrompt(null)}
                      className="px-3 py-1.5 rounded-lg border border-[#454D3E] bg-[#252A24] text-xs text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer"
                    >
                      Edit Input
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        performDirectSubmission(
                          activeTab === "TEXT"
                            ? contextNotes.trim()
                              ? `${claimText.trim()}\n\nAdditional Context: ${contextNotes.trim()}`
                              : claimText.trim()
                            : contextNotes.trim() || null
                        )
                      }
                      disabled={loading}
                      className="px-4 py-1.5 rounded-lg bg-[#2E352D] hover:bg-[#3A4338] border border-[#586353] text-xs font-semibold text-[#F1F0E8] cursor-pointer disabled:opacity-50"
                    >
                      {loading ? "Submitting..." : "Continue with Separate Submission"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Submit Action */}
            <button
              type="submit"
              disabled={loading || checkingDuplicates || linkingClaimId !== null}
              className="w-full py-3 px-4 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs disabled:opacity-50"
            >
              {checkingDuplicates ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Checking Existing Verified &amp; Queued Claims...</span>
                </>
              ) : loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Ingesting Content &amp; Enqueueing Pipeline...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Submit for Election Verification</span>
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* Ethical Governance Notice */}
      <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] text-xs text-[#B9BBAF] flex items-start gap-3 shadow-sm">
        <ShieldCheck className="w-4 h-4 text-[#A3D995] shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="text-[#F1F0E8]">Ethical Governance Notice:</strong> Submissions are ingested anonymously or linked to your Submitter account if signed in. The verification pipeline extracts factual claims and retrieves authoritative ECI/PIB records. Final verdicts are published only after accredited human fact-checker review.
        </div>
      </div>
    </div>
  );
}