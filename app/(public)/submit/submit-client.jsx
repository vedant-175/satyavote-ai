"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Link2,
  FileText,
  Image as ImageIcon,
  Send,
  AlertCircle,
  UploadCloud,
  X,
  RefreshCw,
  CheckCircle2,
  GitMerge,
  ShieldCheck,
  ExternalLink,
  ArrowRight,
  CopyCheck,
} from "lucide-react";
import { CommunitySupportButton } from "@/components/claims/CommunitySupportButton";
import { useTimedLoading, useKeyedTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton, InlineLoadingStatus } from "@/components/ui/LoadingIndicator";

const PRESET_CLAIMS = [
  {
    label: "ECI Voter ID Rule Myth",
    text: "ECI has announced that citizens without physical voter ID cards cannot vote under any circumstances in the upcoming general elections.",
  },
  {
    label: "EVM Battery Percentage Claim",
    text: "Election officials warned that EVMs showing 99% battery are pre-programmed while only 74% battery machines count votes fairly.",
  },
  {
    label: "Postal Ballot Cut-Off Claim",
    text: "The Election Commission of India cancelled all postal ballot counting in Bihar 2025 constituencies before 8 AM.",
  },
];

/**
 * Reusable Submit Hero Component
 * Displays centered main heading with subtle hover elevation and contrasting wide description.
 */
export function SubmitHero({
  title = "Submit Election Information",
  description = "Submit online news links, viral text claims, or election flyers for atomic claim extraction, cross-source evidence grounding, and accredited fact-checker review.",
}) {
  return (
    <div className="space-y-3.5 pb-6 border-b border-[#454D3E] w-full text-center">
      <h1 className="text-center">
        <span className="inline-block font-serif text-3xl sm:text-4xl lg:text-[44px] lg:leading-[52px] font-bold tracking-tight text-[#F1F0E8] transition-all duration-300 hover:text-black hover:-translate-y-0.5 cursor-default select-text">
          {title}
        </span>
      </h1>
      <div className="w-full max-w-3xl mx-auto">
        <p className="text-left text-sm sm:text-base text-white font-semibold leading-relaxed transition-all duration-300 hover:text-black hover:-translate-y-0.5 cursor-default select-text">
          {description}
        </p>
      </div>
    </div>
  );
}

export function SubmitClient() {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState("LINK");
  const [url, setUrl] = useState("");
  const [claimText, setClaimText] = useState("");
  const [contextNotes, setContextNotes] = useState("");

  // Image Upload State
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  // Duplicate Discovery & Form State
  const submitLoader = useTimedLoading();
  const duplicateCheckLoader = useTimedLoading();
  const imageReadLoader = useTimedLoading({ minDurationMs: 250 });
  const linkLoader = useKeyedTimedLoading();
  const isAnySubmissionBusy =
    submitLoader.isPending || duplicateCheckLoader.isPending || linkLoader.isAnyPending;
  const [duplicateResult, setDuplicateResult] = useState(null);
  const [linkedConfirmation, setLinkedConfirmation] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [submittedData, setSubmittedData] = useState(null);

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

  const validateAndProcessImage = async (file) => {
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

    try {
      const previewDataUrl = await imageReadLoader.run(
        () =>
          new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error("Unable to read image file."));
            reader.readAsDataURL(file);
          })
      );
      if (previewDataUrl) {
        setImageFile(file);
        setImagePreview(previewDataUrl);
      }
    } catch {
      setErrorMessage("Unable to preview the selected image file. Please try another file.");
    }
  };

  const removeImage = () => {
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const resetAll = () => {
    setSubmittedData(null);
    setLinkedConfirmation(null);
    setDuplicateResult(null);
    setErrorMessage(null);
    setUrl("");
    setClaimText("");
    setContextNotes("");
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const validateSubmissionInputs = () => {
    if (activeTab === "LINK") {
      if (!url.trim()) {
        setErrorMessage("Please enter a valid URL to verify.");
        return false;
      }
      try {
        const parsed = new URL(url.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          setErrorMessage("Only HTTP and HTTPS URLs are supported.");
          return false;
        }
      } catch {
        setErrorMessage("Please enter a valid, well-formed URL.");
        return false;
      }
    } else if (activeTab === "TEXT") {
      if (!claimText.trim() || claimText.trim().length < 5) {
        setErrorMessage("Claim text must be at least 5 characters long.");
        return false;
      }
    } else if (activeTab === "IMAGE") {
      if (!imageFile) {
        setErrorMessage("Please upload or drop an image (JPG, PNG, or WEBP) to verify.");
        return false;
      }
    }
    return true;
  };

  const buildCombinedRawText = () => {
    if (activeTab === "TEXT") {
      return contextNotes.trim()
        ? `${claimText.trim()}\n\nAdditional Context: ${contextNotes.trim()}`
        : claimText.trim();
    }
    return contextNotes.trim() || null;
  };

  const submitToPipeline = async () => {
    if (submitLoader.isPending) return;
    setErrorMessage(null);

    try {
      const outcome = await submitLoader.run(async () => {
        const finalRawText = buildCombinedRawText();
        let res;

        if (activeTab === "IMAGE") {
          const formData = new FormData();
          formData.append("type", "IMAGE");
          formData.append("language", "en");
          if (finalRawText) formData.append("rawText", finalRawText);
          if (imageFile) formData.append("file", imageFile);

          res = await fetch("/api/submissions", {
            method: "POST",
            body: formData,
          });
        } else {
          const payload = {
            type: activeTab,
            url: activeTab === "LINK" ? url.trim() : null,
            rawText: finalRawText,
            imageUrl: null,
            language: "en",
          };

          res = await fetch("/api/submissions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        }

        const data = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, data };
      });

      if (!outcome) return;
      if (!outcome.ok) {
        if (outcome.status === 401) {
          router.push("/login?callbackUrl=/submit");
          return;
        }
        setErrorMessage(
          outcome.data?.error?.message || "Submission failed. Please check your inputs."
        );
        return;
      }

      const submissionId = outcome.data?.data?.submissionId;
      setDuplicateResult(null);
      setSubmittedData({ id: submissionId });
    } catch {
      setErrorMessage("Network error: failed to submit. Please check your connection.");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isAnySubmissionBusy || imageReadLoader.isPending) return;
    setErrorMessage(null);

    if (!validateSubmissionInputs()) return;

    const textToInspect =
      activeTab === "TEXT" ? claimText.trim() : contextNotes.trim();

    // Run semantic & proposition-level duplicate pre-check when claim text or context is provided
    if (textToInspect && textToInspect.length >= 5) {
      try {
        const checkOutcome = await duplicateCheckLoader.run(async () => {
          const checkRes = await fetch("/api/claims/check-duplicates", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: activeTab,
              text: textToInspect,
              url: activeTab === "LINK" ? url.trim() : null,
            }),
          });

          const checkJson = await checkRes.json().catch(() => ({}));
          return { ok: checkRes.ok, status: checkRes.status, checkJson };
        });

        if (checkOutcome) {
          if (checkOutcome.status === 401) {
            router.push("/login?callbackUrl=/submit");
            return;
          }

          if (!checkOutcome.ok) {
            setErrorMessage(
              checkOutcome.checkJson?.error?.message || "Submission failed pre-check validation."
            );
            return;
          }

          const dupData = checkOutcome.checkJson?.data;
          if (dupData && dupData.isElectionRelated === false) {
            setErrorMessage(
              dupData.scopeReason ||
                "Only election-related claims in English can be verified on SatyaVote AI."
            );
            return;
          }

          if (
            dupData &&
            dupData.matchOutcome !== "NONE" &&
            Array.isArray(dupData.matches) &&
            dupData.matches.length > 0
          ) {
            setDuplicateResult(dupData);
            return;
          }
        }
      } catch {
        // Non-blocking fallback to backend validation if pre-check fails cleanly
      }
    }

    await submitToPipeline();
  };

  const handleLinkToExistingClaim = async (match) => {
    if (!match?.claimId || linkLoader.isPending(match.claimId) || isAnySubmissionBusy) return;
    setErrorMessage(null);

    try {
      const outcome = await linkLoader.run(match.claimId, async () => {
        const res = await fetch("/api/submissions/link-duplicate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: activeTab,
            rawText: buildCombinedRawText(),
            url: activeTab === "LINK" ? url.trim() : null,
            language: "en",
            canonicalClaimId: match.claimId,
            similarityScore: typeof match.similarityScore === "number" ? match.similarityScore : 0.85,
            matchType: match.matchType === "HIGH_CONFIDENCE" ? "HIGH_CONFIDENCE" : "POSSIBLE",
            matchReason: match.matchExplanation || "Selected matching canonical claim during submission.",
            alsoSupport: true,
          }),
        });

        const json = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, json };
      });

      if (!outcome) return;
      if (outcome.status === 401) {
        router.push("/login?callbackUrl=/submit");
        return;
      }

      if (!outcome.ok) {
        setErrorMessage(
          outcome.json?.error?.message || "Failed to link submission to existing claim."
        );
        return;
      }

      setDuplicateResult(null);
      setLinkedConfirmation({
        submissionId: outcome.json.data.submissionId,
        canonicalClaim: outcome.json.data.canonicalClaim,
        supportCount: outcome.json.data.supportCount ?? match.supportCount,
        userSupported: Boolean(outcome.json.data.userSupported),
      });
    } catch {
      setErrorMessage("Network error while linking submission to existing claim.");
    }
  };

  return (
    <div className="max-w-3xl xl:max-w-[780px] 2xl:max-w-[880px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 w-full space-y-6 sm:space-y-8 text-[#F1F0E8]">
      {/* 1. Main Heading & Introduction Hero Section */}
      <SubmitHero />

      {/* Confirmation State if linked to an existing canonical claim */}
      {linkedConfirmation ? (
        <div className="bg-[#252A24] border border-[#454D3E] rounded-2xl p-8 sm:p-10 space-y-6 shadow-lg">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-full bg-[#1E2E1C] border border-[#384E34] text-[#86BF78] flex items-center justify-center mx-auto shadow-xs">
              <GitMerge className="w-7 h-7" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#F1F0E8]">
              Linked to Existing Canonical Claim &amp; Supported (+1)
            </h2>
            <p className="text-sm text-[#B9BBAF] max-w-xl mx-auto leading-relaxed">
              Your submission record has been preserved and connected to this matching election claim instead of creating a redundant duplicate.
            </p>
            <div className="inline-block mt-1 px-3.5 py-1.5 rounded-lg bg-[#1C211C] text-xs font-mono text-[#86BF78] border border-[#454D3E]">
              Submission Ref: {linkedConfirmation.submissionId}
            </div>
          </div>

          {linkedConfirmation.canonicalClaim && (
            <div className="rounded-xl bg-[#1C211C] border border-[#454D3E] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-[#86BF78] uppercase font-semibold">
                  Canonical Claim #{linkedConfirmation.canonicalClaim.id.slice(0, 8)}
                </span>
                <span className="px-2.5 py-0.5 rounded bg-[#252A24] border border-[#454D3E] font-mono text-[#F1F0E8]">
                  {linkedConfirmation.canonicalClaim.finalVerdict || linkedConfirmation.canonicalClaim.aiVerdict}
                </span>
              </div>
              <p className="text-sm sm:text-base font-serif text-[#F1F0E8] border-l-2 border-[#788766] pl-3">
                &ldquo;{linkedConfirmation.canonicalClaim.text}&rdquo;
              </p>
              <CommunitySupportButton
                claimId={linkedConfirmation.canonicalClaim.id}
                initialSupportCount={linkedConfirmation.supportCount}
                initialUserSupported={linkedConfirmation.userSupported}
              />
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => router.push(`/result/${linkedConfirmation.submissionId}`)}
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold transition-colors cursor-pointer"
            >
              View Submission Receipt
            </button>
            {linkedConfirmation.canonicalClaim && (
              <Link
                href={`/claims/${linkedConfirmation.canonicalClaim.id}`}
                className="w-full sm:w-auto px-5 py-2.5 rounded-lg border border-[#454D3E] bg-[#1C211C] hover:bg-[#2E352D] text-[#F1F0E8] text-sm font-semibold transition-colors text-center"
              >
                Open Public Claim Page
              </Link>
            )}
            <button
              type="button"
              onClick={resetAll}
              className="w-full sm:w-auto px-4 py-2 text-xs text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer"
            >
              Submit Another Claim
            </button>
          </div>
        </div>
      ) : submittedData ? (
        <div className="bg-[#252A24] border border-[#454D3E] rounded-2xl p-8 sm:p-10 text-center space-y-5 shadow-lg">
          <div className="w-14 h-14 rounded-full bg-[#1E2E1C] border border-[#384E34] text-[#86BF78] flex items-center justify-center mx-auto shadow-xs">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold text-[#F1F0E8]">
              Information Submitted Successfully
            </h2>
            <p className="text-sm text-[#B9BBAF] max-w-lg mx-auto leading-relaxed">
              Your submission has been received and queued into the AI verification pipeline for
              fact extraction and evidence grounding.
            </p>
            <div className="inline-block mt-2 px-3.5 py-1.5 rounded-lg bg-[#1C211C] text-xs font-mono text-[#86BF78] border border-[#454D3E]">
              Reference ID: {submittedData.id}
            </div>
          </div>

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
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg border border-[#454D3E] bg-[#1C211C] hover:bg-[#2E352D] text-[#F1F0E8] text-sm font-semibold transition-colors cursor-pointer"
            >
              Return to Submitter Dashboard
            </button>
            <button
              type="button"
              onClick={resetAll}
              className="w-full sm:w-auto px-4 py-2 text-xs text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer"
            >
              Submit Another Claim
            </button>
          </div>
        </div>
      ) : (
        /* 3. Form Container */
        <div className="bg-[#252A24] border border-[#454D3E] rounded-2xl p-6 sm:p-9 lg:p-10 shadow-lg space-y-7">
          {/* 4. Submission Options (Tabs) */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2 p-1.5 rounded-xl bg-[#1C211C] border border-[#454D3E]">
              <button
                type="button"
                disabled={isAnySubmissionBusy}
                onClick={() => {
                  setActiveTab("LINK");
                  setErrorMessage(null);
                  setDuplicateResult(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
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
                disabled={isAnySubmissionBusy}
                onClick={() => {
                  setActiveTab("TEXT");
                  setErrorMessage(null);
                  setDuplicateResult(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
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
                disabled={isAnySubmissionBusy}
                onClick={() => {
                  setActiveTab("IMAGE");
                  setErrorMessage(null);
                  setDuplicateResult(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  activeTab === "IMAGE"
                    ? "bg-[#788766] text-[#F1F0E8] shadow-xs"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24]"
                }`}
              >
                <ImageIcon className="w-4 h-4" />
                <span>Image / Flyer</span>
              </button>
            </div>

            <p className="text-xs text-[#B9BBAF] px-1">
              {activeTab === "LINK" && "Verify published news articles, online reports, or social media links."}
              {activeTab === "TEXT" && "Verify a specific statement, viral WhatsApp forward, or quoted speech."}
              {activeTab === "IMAGE" && "Upload campaign flyers, posters, or screenshots circulating online."}
            </p>
          </div>

          {/* Error Alert */}
          {errorMessage && (
            <div className="p-3.5 rounded-lg bg-[#331C1C] border border-[#573333] text-[#E57878] text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#E57878] shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* 5. TAB 1: LINK SUBMISSION */}
            {activeTab === "LINK" && (
              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-[#F1F0E8] mb-2">
                    Paste the URL of the news article or social media post.
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#B9BBAF]">
                      <Link2 className="w-4 h-4" />
                    </div>
                    <input
                      type="url"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      required
                      placeholder="https://example.com/election-news-article"
                      className="w-full pl-10 pr-4 py-3 text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766] transition-colors"
                    />
                  </div>
                  <p className="text-xs text-[#B9BBAF] mt-1.5">
                    Public news links and social media posts are cross-referenced with official Election Commission records.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#F1F0E8] mb-2">
                    Additional Context (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={contextNotes}
                    onChange={(e) => setContextNotes(e.target.value)}
                    placeholder="Provide any details on where or when you found this link circulating..."
                    className="w-full px-4 py-2.5 text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766] transition-colors leading-relaxed"
                  />
                </div>
              </div>
            )}

            {/* 5. TAB 2: TEXT SUBMISSION */}
            {activeTab === "TEXT" && (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-semibold text-[#F1F0E8]">
                      Enter the exact election-related statement you want verified.
                    </label>
                    <span className="text-xs text-[#B9BBAF] font-mono">
                      {claimText.length} / 15,000 characters
                    </span>
                  </div>
                  <textarea
                    rows={5}
                    value={claimText}
                    onChange={(e) => {
                      setClaimText(e.target.value);
                      if (duplicateResult) setDuplicateResult(null);
                    }}
                    required
                    placeholder="Paste election-related claim statement or speech quote in English..."
                    className="w-full px-4 py-3 text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766] leading-relaxed transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#F1F0E8] mb-2">
                    Additional Context (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={contextNotes}
                    onChange={(e) => setContextNotes(e.target.value)}
                    placeholder="Where did you see this claim circulating? (e.g. WhatsApp forward, public rally, social media post)"
                    className="w-full px-4 py-2.5 text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766] transition-colors leading-relaxed"
                  />
                </div>

                {/* Sample Quick Preset Pills */}
                <div className="pt-1">
                  <span className="text-xs font-semibold text-[#B9BBAF] block mb-2">
                    Sample Election Claims (Click to test):
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {PRESET_CLAIMS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setClaimText(preset.text);
                          setDuplicateResult(null);
                        }}
                        className="text-xs px-3 py-1.5 rounded-lg bg-[#1C211C] hover:bg-[#2E352D] border border-[#454D3E] text-[#86BF78] font-medium transition-colors cursor-pointer text-left"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 5. TAB 3: IMAGE SUBMISSION */}
            {activeTab === "IMAGE" && (
              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-[#F1F0E8] mb-2">
                    Upload an image containing election-related information.
                  </label>

                  {!imagePreview ? (
                    <div
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-xl p-8 sm:p-10 text-center cursor-pointer transition-all ${
                        isDragging
                          ? "border-[#788766] bg-[#2E352D]"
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
                      <div className="w-12 h-12 rounded-full bg-[#252A24] border border-[#454D3E] flex items-center justify-center text-[#86BF78] mx-auto mb-3 shadow-xs">
                        <UploadCloud className="w-6 h-6" />
                      </div>
                      <div className="text-sm font-semibold text-[#F1F0E8]">
                        Click to browse or drag and drop image here
                      </div>
                      <div className="text-xs text-[#B9BBAF] mt-1">
                        Supports JPG, JPEG, PNG, or WEBP (up to 5 MB)
                      </div>
                      {imageReadLoader.isPending && (
                        <div className="pt-3 flex justify-center">
                          <InlineLoadingStatus
                            phase={imageReadLoader.phase}
                            loadingText="Reading image..."
                            stillProcessingText="Still reading image..."
                          />
                        </div>
                      )}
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
                          className="absolute top-2 right-2 p-1.5 rounded-full bg-[#1C211C]/90 text-[#F1F0E8] hover:bg-[#331C1C] hover:text-[#E57878] transition-colors"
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
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#252A24] hover:bg-[#2E352D] text-[#F1F0E8] border border-[#454D3E] transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-[#86BF78]" />
                            <span>Replace Image</span>
                          </button>
                          <button
                            type="button"
                            onClick={removeImage}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#331C1C] hover:bg-[#482828] text-[#E57878] border border-[#573333] transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#F1F0E8] mb-2">
                    Additional Context (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={contextNotes}
                    onChange={(e) => setContextNotes(e.target.value)}
                    placeholder="Provide details on where this image or flyer was found circulating..."
                    className="w-full px-4 py-2.5 text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766] transition-colors leading-relaxed"
                  />
                </div>
              </div>
            )}

            {/* English & Election Scope Policy Row */}
            <div className="border-t border-[#454D3E] pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-sm font-semibold text-[#F1F0E8] block">Intake Policy &amp; Language</span>
                <span className="text-xs text-[#B9BBAF]">
                  English-language election, voting, candidate, and ECI claims only
                </span>
              </div>
              <span className="self-start sm:self-auto px-3.5 py-1.5 rounded-lg text-xs font-semibold border bg-[#1E2E1C] text-[#A3D995] border-[#375231]">
                English &bull; Election-Only
              </span>
            </div>

            {/* Duplicate Claim Discovery Panel */}
            {duplicateResult && duplicateResult.matches?.length > 0 && (
              <div className="rounded-xl border border-[#5E4425] bg-[#1C211C] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#454D3E] pb-3">
                  <div className="space-y-1">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#F0B873] flex items-center gap-1.5">
                      <CopyCheck className="w-4 h-4 text-[#F0B873]" />
                      <span>
                        {duplicateResult.matchOutcome === "HIGH_CONFIDENCE"
                          ? "High-Confidence Duplicate Election Claim Found"
                          : "Possible Matching Election Claims Found"}
                      </span>
                    </span>
                    <p className="text-xs text-[#B9BBAF]">
                      {duplicateResult.matchOutcome === "HIGH_CONFIDENCE"
                        ? "This proposition closely matches an existing tracked claim. You can link your submission and +1 support it instead of starting a redundant check."
                        : "Inspect these similar claims. Link & +1 support if one states the exact same claim, or continue with a separate submission."}
                    </p>
                  </div>
                  {duplicateResult.contradictionsBlocked > 0 && (
                    <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-[#252A24] border border-[#454D3E] text-[#86BF78] shrink-0">
                      {duplicateResult.contradictionsBlocked} contradictory/different-scope excluded
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  {duplicateResult.matches.map((match) => (
                    <div
                      key={match.claimId}
                      className="rounded-xl bg-[#252A24] border border-[#454D3E] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded border font-semibold ${
                              match.matchType === "HIGH_CONFIDENCE"
                                ? "bg-[#332515] text-[#F0B873] border-[#5E4425]"
                                : "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]"
                            }`}
                          >
                            {match.matchType === "HIGH_CONFIDENCE" ? "Strong Match" : "Possible Match"}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#1C211C] text-[#86BF78] border border-[#384E34]">
                            {match.publicationStatus}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E]">
                            <ShieldCheck className="w-3 h-3 inline mr-1 text-[#86BF78]" />
                            {match.finalVerdict ? `VERDICT: ${match.finalVerdict}` : `AI: ${match.aiVerdict}`}
                          </span>
                        </div>
                        <span className="text-[#B9BBAF]">
                          {match.topic || "General"} &middot; {match.state || "National"}
                        </span>
                      </div>

                      <p className="text-sm font-serif text-[#F1F0E8] border-l-2 border-[#788766] pl-3 leading-relaxed">
                        &ldquo;{match.text}&rdquo;
                      </p>

                      {match.matchExplanation && (
                        <p className="text-xs text-[#B9BBAF] leading-relaxed">
                          {match.matchExplanation}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#454D3E]">
                        <div className="flex items-center gap-3 flex-wrap">
                          <CommunitySupportButton
                            claimId={match.claimId}
                            initialSupportCount={match.supportCount || 0}
                            initialUserSupported={Boolean(match.userSupported)}
                            compact
                          />
                          <Link
                            href={`/claims/${match.claimId}`}
                            target="_blank"
                            className="text-xs text-[#86BF78] hover:underline inline-flex items-center gap-1 font-medium"
                          >
                            <span>Inspect Claim</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>

                        <LoadingButton
                          type="button"
                          phase={linkLoader.getPhase(match.claimId)}
                          loadingText="Linking..."
                          stillProcessingText="Still linking..."
                          spinnerClassName="w-3.5 h-3.5"
                          contentClassName="inline-flex items-center justify-center gap-1.5"
                          onClick={() => handleLinkToExistingClaim(match)}
                          disabled={isAnySubmissionBusy}
                          className="px-3.5 py-2 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <GitMerge className="w-3.5 h-3.5" />
                          <span>Use Existing Claim &amp; +1 Support</span>
                        </LoadingButton>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#454D3E]">
                  <span className="text-xs text-[#B9BBAF]">
                    None of these express the exact claim, numbers, dates, or election context?
                  </span>
                  <LoadingButton
                    type="button"
                    phase={submitLoader.phase}
                    loadingText={activeTab === "IMAGE" ? "Uploading..." : "Submitting..."}
                    stillProcessingText="Still processing..."
                    spinnerClassName="w-3.5 h-3.5"
                    contentClassName="inline-flex items-center justify-center gap-1.5"
                    onClick={() => submitToPipeline()}
                    disabled={isAnySubmissionBusy}
                    className="px-4 py-2 rounded-lg bg-[#252A24] hover:bg-[#2E352D] border border-[#454D3E] text-[#F1F0E8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span>Continue With Separate Submission</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </LoadingButton>
                </div>
              </div>
            )}

            {/* 6. Submit Action */}
            <LoadingButton
              type="submit"
              phase={
                duplicateCheckLoader.isPending
                  ? duplicateCheckLoader.phase
                  : submitLoader.phase
              }
              loadingText={
                duplicateCheckLoader.isPending
                  ? "Checking claims..."
                  : activeTab === "IMAGE"
                  ? "Uploading..."
                  : "Submitting..."
              }
              stillProcessingText={
                duplicateCheckLoader.isPending
                  ? "Still checking..."
                  : activeTab === "IMAGE"
                  ? "Still uploading..."
                  : "Still processing..."
              }
              spinnerClassName="w-4 h-4"
              contentClassName="inline-flex items-center justify-center gap-2"
              disabled={isAnySubmissionBusy || imageReadLoader.isPending}
              className="w-full py-3.5 px-6 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm sm:text-base font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
              <span>Submit for Election Verification</span>
            </LoadingButton>
          </form>
        </div>
      )}
    </div>
  );
}
