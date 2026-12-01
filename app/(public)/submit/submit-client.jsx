"use client";

import { useState, useRef } from "react";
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
  CheckCircle2,
} from "lucide-react";

const PRESET_CLAIMS = [
  {
    label: "ECI Voter ID Myth (English)",
    lang: "en",
    text: "ECI has announced that citizens without physical voter ID cards cannot vote under any circumstances in the upcoming general elections.",
  },
  {
    label: "ईवीएम बैटरी दावा (Hindi)",
    lang: "hi",
    text: "सोशल मीडिया पर दावा किया जा रहा है कि 99% बैटरी वाली ईवीएम में पहले से वोट सेट किए गए हैं और केवल 74% बैटरी वाली निष्पक्ष हैं।",
  },
  {
    label: "ਵੋਟਰ ਸੂਚੀ ਨਿਯਮ (Punjabi)",
    lang: "pa",
    text: "ਦਾਅਵਾ ਕੀਤਾ ਜਾ ਰਿਹਾ ਹੈ ਕਿ ਜਿਨ੍ਹਾਂ ਵੋਟਰਾਂ ਕੋਲ ਆਧਾਰ ਕਾਰਡ ਨਹੀਂ ਹੈ, ਉਨ੍ਹਾਂ ਦੇ ਨਾਂ ਵੋਟਰ ਸੂਚੀ ਵਿੱਚੋਂ ਕੱਟ ਦਿੱਤੇ ਗਏ ਹਨ।",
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
  const [language, setLanguage] = useState("en");

  // Image Upload State
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  // Form State
  const [loading, setLoading] = useState(false);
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
    if (loading) return;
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

    setLoading(true);

    try {
      let finalRawText = null;
      if (activeTab === "LINK") {
        finalRawText = contextNotes.trim() || null;
      } else if (activeTab === "TEXT") {
        finalRawText = contextNotes.trim()
          ? `${claimText.trim()}\n\nAdditional Context: ${contextNotes.trim()}`
          : claimText.trim();
      } else if (activeTab === "IMAGE") {
        finalRawText = contextNotes.trim() || null;
      }

      const payload = {
        type: activeTab,
        url: activeTab === "LINK" ? url.trim() : null,
        rawText: finalRawText,
        imageUrl: activeTab === "IMAGE" ? imagePreview : null,
        language,
      };

      const res = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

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
      setSubmittedData({
        id: submissionId,
      });
      setLoading(false);
    } catch {
      setErrorMessage("Network error: failed to submit. Please check your connection.");
      setLoading(false);
    }
  };

  return (
    <div className="max-w-[880px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 w-full space-y-6 sm:space-y-8 text-[#F1F0E8]">
      {/* 1. Main Heading & Introduction Hero Section */}
      <SubmitHero />

      {/* Confirmation State if just submitted */}
      {submittedData ? (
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
        /* 3. Form Container */
        <div className="bg-[#252A24] border border-[#454D3E] rounded-2xl p-6 sm:p-9 lg:p-10 shadow-lg space-y-7">
          {/* 4. Submission Options (Tabs) */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2 p-1.5 rounded-xl bg-[#1C211C] border border-[#454D3E]">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("LINK");
                  setErrorMessage(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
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
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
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
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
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
                    onChange={(e) => setClaimText(e.target.value)}
                    required
                    placeholder="Paste viral claim text or speech quote in English, Hindi, or Punjabi..."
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
                          setLanguage(preset.lang);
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

            {/* Language Selection */}
            <div className="border-t border-[#454D3E] pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-sm font-semibold text-[#F1F0E8] block">Content Language</span>
                <span className="text-xs text-[#B9BBAF]">Select the primary language of the submitted material</span>
              </div>
              <div className="flex items-center gap-2">
                {[
                  { code: "en", label: "English" },
                  { code: "hi", label: "हिन्दी (Hindi)" },
                  { code: "pa", label: "ਪੰਜਾਬੀ (Punjabi)" },
                ].map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setLanguage(lang.code)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      language === lang.code
                        ? "bg-[#788766] text-[#F1F0E8] border-[#788766] shadow-xs"
                        : "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E] hover:text-[#F1F0E8] hover:bg-[#252A24]"
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 6. Submit Action */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-6 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm sm:text-base font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting Claim...</span>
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
    </div>
  );
}
