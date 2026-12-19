import React, { useCallback, useEffect, useState } from 'react';
import {
  MessageSquare,
  Bot,
  UserCheck,
  Send,
  Megaphone,
  Settings2,
  CheckCheck,
  Sparkles,
  RefreshCw
} from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { getSocket } from '@/services/socket';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select, Textarea } from '@/components/ui/FormControls';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';

export function WhatsappDashboardPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('INBOX'); // OVERVIEW | INBOX | AI_CONFIG | CAMPAIGNS
  const [overview, setOverview] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [selectedConv, setSelectedConv] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [replyText, setReplyText] = useState('');
  const [employees, setEmployees] = useState([]);

  // Simulator Modal
  const [simOpen, setSimOpen] = useState(false);
  const [simForm, setSimForm] = useState({ phone: '+919811112222', senderName: 'Aarav Mehta', text: 'Do you have black jeans in size L?' });

  // AI Config
  const [aiConfig, setAiConfig] = useState(null);

  // Campaigns
  const [campaigns, setCampaigns] = useState([]);
  const [campForm, setCampForm] = useState({
    name: '',
    segment: 'ALL_OPTED_IN',
    templateName: 'stylehub_new_arrivals_v1',
    messagePreview: 'Hello from StyleHub! Explore our latest Festive Collection in-store this weekend.',
    sendNow: true
  });

  const loadInbox = useCallback(async () => {
    const [ovRes, convRes, empRes] = await Promise.all([
      api.get('/whatsapp/overview'),
      api.get(`/whatsapp/conversations${statusFilter ? `?status=${statusFilter}` : ''}`),
      api.get('/employees')
    ]);
    setOverview(ovRes.data.data);
    setConversations(convRes.data.data || []);
    setEmployees(empRes.data.data || []);
  }, [statusFilter]);

  const openConversation = useCallback(async (id) => {
    const res = await api.get(`/whatsapp/conversations/${id}`);
    setSelectedConv(res.data.data);
  }, []);

  useEffect(() => {
    loadInbox();
    const socket = getSocket();
    const onNewMsg = (evt) => {
      loadInbox();
      if (selectedConv && evt.conversationId === selectedConv.id) {
        openConversation(selectedConv.id);
      }
    };
    socket.on('whatsapp:new-message', onNewMsg);
    socket.on('whatsapp:handover', loadInbox);
    return () => {
      socket.off('whatsapp:new-message', onNewMsg);
      socket.off('whatsapp:handover', loadInbox);
    };
  }, [loadInbox, openConversation, selectedConv]);

  useEffect(() => {
    if (tab === 'AI_CONFIG') {
      api.get('/settings').then((res) => setAiConfig(res.data.data));
    }
    if (tab === 'CAMPAIGNS') {
      api.get('/whatsapp/campaigns').then((res) => setCampaigns(res.data.data || []));
    }
  }, [tab]);

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || !selectedConv) return;
    try {
      await api.post(`/whatsapp/conversations/${selectedConv.id}/reply`, { content: replyText });
      setReplyText('');
      await openConversation(selectedConv.id);
      await loadInbox();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleHandover = async () => {
    if (!selectedConv) return;
    await api.post(`/whatsapp/conversations/${selectedConv.id}/handover`, { reason: 'Manual staff takeover' });
    toast.info('Switched to Human Handling (AI paused)');
    await openConversation(selectedConv.id);
    await loadInbox();
  };

  const handleCloseAndResume = async (resumeAi) => {
    if (!selectedConv) return;
    await api.post(`/whatsapp/conversations/${selectedConv.id}/close`, { resumeAi });
    toast.success(resumeAi ? 'AI Assistant resumed' : 'Conversation closed');
    await openConversation(selectedConv.id);
    await loadInbox();
  };

  const handleSimulateInbound = async (e) => {
    e.preventDefault();
    try {
      await api.post('/whatsapp/simulate-inbound', simForm);
      setSimOpen(false);
      toast.success('Inbound WhatsApp message processed by AI & Webhook Engine!');
      await loadInbox();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleSaveAiConfig = async (e) => {
    e.preventDefault();
    try {
      await api.put('/settings', {
        whatsappChatbotEnabled: aiConfig.whatsappChatbotEnabled,
        aiModel: aiConfig.aiModel,
        aiSystemPrompt: aiConfig.aiSystemPrompt
      });
      toast.success('AI Chatbot settings updated');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleCreateCampaign = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/whatsapp/campaigns', campForm);
      const created = res.data.data;
      toast.success(
        `Campaign queued: ${created.consentVerifiedCount} opted-in sent, ${created.suppressedCount} suppressed without marketing consent!`
      );
      setCampForm({ ...campForm, name: '' });
      const listRes = await api.get('/whatsapp/campaigns');
      setCampaigns(listRes.data.data || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold">WhatsApp Business &amp; Gemini AI</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            <Badge variant={overview?.integrationMode === 'live_meta_cloud_api' ? 'success' : 'warning'}>
              Meta WhatsApp: {overview?.integrationMode === 'live_meta_cloud_api' ? 'Live Cloud API' : 'Dev Mock Mode'}
            </Badge>
            <Badge variant={overview?.geminiMode === 'live_gemini_api' ? 'success' : 'warning'}>
              Gemini AI: {overview?.geminiMode === 'live_gemini_api' ? 'Live Gemini API' : 'DB-Grounded Dev Mode'}
            </Badge>
          </div>
        </div>
        <Button variant="gold" onClick={() => setSimOpen(true)}>
          <Sparkles className="h-4 w-4" /> Test Customer Enquiry
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <Button variant={tab === 'OVERVIEW' ? 'default' : 'outline'} size="sm" onClick={() => setTab('OVERVIEW')}>Overview</Button>
        <Button variant={tab === 'INBOX' ? 'default' : 'outline'} size="sm" onClick={() => setTab('INBOX')}>Conversation Inbox</Button>
        <Button variant={tab === 'AI_CONFIG' ? 'default' : 'outline'} size="sm" onClick={() => setTab('AI_CONFIG')}>
          <Settings2 className="h-3.5 w-3.5" /> AI Configuration
        </Button>
        <Button variant={tab === 'CAMPAIGNS' ? 'default' : 'outline'} size="sm" onClick={() => setTab('CAMPAIGNS')}>
          <Megaphone className="h-3.5 w-3.5" /> Campaigns
        </Button>
      </div>

      {tab === 'OVERVIEW' && overview && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card><CardContent className="p-5"><p className="text-xs text-[#71717A]">TOTAL CONVERSATIONS</p><p className="mt-1 text-3xl font-bold">{overview.totalConversations}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs text-[#71717A]">AI-HANDLED / HUMAN-HANDLED</p><p className="mt-1 text-3xl font-bold">{overview.aiHandled} / {overview.humanHandled}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs text-[#71717A]">SENT / DELIVERED / FAILED</p><p className="mt-1 text-2xl font-bold">{overview.messagesSent} / {overview.messagesDelivered} / {overview.failedMessages}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs text-[#71717A]">AI RESOLUTION RATE</p><p className="mt-1 text-3xl font-bold text-emerald-700">{overview.aiResolutionRate}%</p></CardContent></Card>
        </div>
      )}

      {tab === 'INBOX' && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Conversation List */}
          <Card className="lg:col-span-4">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">Conversations</CardTitle>
                <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 w-36 text-xs">
                  <option value="">All Status</option>
                  <option value="AI_HANDLING">AI Handling</option>
                  <option value="HUMAN_HANDLING">Human Support</option>
                  <option value="CLOSED">Closed</option>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="divide-y divide-[#EFECE6] max-h-[540px] overflow-y-auto p-2">
              {conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openConversation(c.id)}
                  className={`w-full rounded-lg p-3 text-left transition cursor-pointer ${
                    selectedConv?.id === c.id ? 'bg-[#EFECE6]' : 'hover:bg-[#FAF8F5]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{c.customerName || c.phone}</span>
                    <Badge variant={c.status === 'HUMAN_HANDLING' ? 'warning' : c.status === 'AI_HANDLING' ? 'gold' : 'secondary'}>
                      {c.status === 'HUMAN_HANDLING' ? 'HUMAN' : c.status === 'AI_HANDLING' ? 'AI' : 'CLOSED'}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#71717A]">{c.phone}</p>
                  <p className="mt-1 truncate text-xs text-[#3F3F46]">{c.lastMessageText}</p>
                </button>
              ))}
            </CardContent>
          </Card>

          {/* Thread & Controls */}
          <Card className="lg:col-span-8 flex flex-col">
            {!selectedConv ? (
              <CardContent className="flex flex-1 items-center justify-center py-24 text-sm text-[#71717A]">
                Select a WhatsApp conversation to view AI tool traces &amp; reply
              </CardContent>
            ) : (
              <>
                <CardHeader className="border-b border-[#EFECE6] pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{selectedConv.customerName || selectedConv.phone}</CardTitle>
                      <CardDescription>
                        {selectedConv.phone} • Status: {selectedConv.status}
                        {selectedConv.handoverReason ? ` • ${selectedConv.handoverReason}` : ''}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selectedConv.status === 'AI_HANDLING' ? (
                        <Button size="sm" variant="outline" onClick={handleHandover}>
                          <UserCheck className="h-3.5 w-3.5" /> Take Over (Pause AI)
                        </Button>
                      ) : (
                        <Button size="sm" variant="gold" onClick={() => handleCloseAndResume(true)}>
                          <RefreshCw className="h-3.5 w-3.5" /> Resume AI
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => handleCloseAndResume(false)}>
                        Close Thread
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="flex-1 space-y-3 overflow-y-auto p-4 max-h-[380px] bg-[#FAF8F5]/60">
                  {(selectedConv.messages || []).map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col max-w-[82%] rounded-xl p-3 text-sm ${
                        m.direction === 'INBOUND'
                          ? 'bg-white border border-[#E5E0D5] self-start'
                          : m.senderType === 'AI'
                          ? 'bg-[#18181B] text-[#FAF8F5] self-end ml-auto'
                          : 'bg-[#C5A059] text-[#18181B] self-end ml-auto'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-4 text-[10px] opacity-75">
                        <span className="font-semibold uppercase flex items-center gap-1">
                          {m.senderType === 'AI' && <Bot className="h-3 w-3" />}
                          {m.senderType}
                        </span>
                        <span className="flex items-center gap-1">
                          {formatDateTime(m.sentAt)}
                          {m.direction === 'OUTBOUND' && <CheckCheck className="h-3 w-3" />}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap">{m.content}</p>
                    </div>
                  ))}

                  {selectedConv.aiHistory?.some((h) => h.role === 'TOOL') && (
                    <div className="rounded-lg border border-dashed border-[#C5A059]/60 bg-white p-3 text-xs">
                      <p className="font-semibold text-[#8A6824]">Live Database Tool Executions:</p>
                      {selectedConv.aiHistory
                        .filter((h) => h.role === 'TOOL')
                        .map((h) => (
                          <p key={h.id} className="mt-1 font-mono text-[11px] text-[#52525B]">
                            → {h.toolName}({JSON.stringify(h.toolArgsJson)})
                          </p>
                        ))}
                    </div>
                  )}
                </CardContent>

                <form onSubmit={handleSendReply} className="flex gap-2 border-t border-[#EFECE6] p-3">
                  <Input
                    placeholder="Type staff WhatsApp reply..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                  />
                  <Button type="submit" variant="gold">
                    <Send className="h-4 w-4" /> Send
                  </Button>
                </form>
              </>
            )}
          </Card>
        </div>
      )}

      {tab === 'AI_CONFIG' && aiConfig && (
        <Card>
          <CardHeader>
            <CardTitle>Gemini AI Shopping Assistant Settings</CardTitle>
            <CardDescription>Control live Gemini model, system prompt, and permitted store database tools</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveAiConfig} className="space-y-4">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={aiConfig.whatsappChatbotEnabled}
                  onChange={(e) => setAiConfig((c) => ({ ...c, whatsappChatbotEnabled: e.target.checked }))}
                />
                Enable AI Auto-Responder for New WhatsApp Enquiries
              </label>

              <div>
                <Label>Gemini Model</Label>
                <Input
                  disabled={!isAdmin}
                  value={aiConfig.aiModel}
                  onChange={(e) => setAiConfig((c) => ({ ...c, aiModel: e.target.value }))}
                  className="mt-1 max-w-sm"
                />
              </div>

              <div>
                <Label>System Prompt</Label>
                <Textarea
                  disabled={!isAdmin}
                  rows={8}
                  value={aiConfig.aiSystemPrompt}
                  onChange={(e) => setAiConfig((c) => ({ ...c, aiSystemPrompt: e.target.value }))}
                  className="mt-1 font-mono text-xs"
                />
              </div>

              {isAdmin && <Button type="submit" variant="gold">Save AI Configuration</Button>}
            </form>
          </CardContent>
        </Card>
      )}

      {tab === 'CAMPAIGNS' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {isAdmin && (
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Launch Consented Campaign</CardTitle>
                <CardDescription>Automatically suppresses customers who opted out or sent STOP</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateCampaign} className="space-y-3">
                  <div>
                    <Label>Campaign Name</Label>
                    <Input required value={campForm.name} onChange={(e) => setCampForm((c) => ({ ...c, name: e.target.value }))} className="mt-1" />
                  </div>
                  <div>
                    <Label>Audience Segment</Label>
                    <Select value={campForm.segment} onChange={(e) => setCampForm((c) => ({ ...c, segment: e.target.value }))} className="mt-1">
                      <option value="ALL_OPTED_IN">All Marketing Opted-In Customers</option>
                      <option value="GOLD_PLATINUM">Gold &amp; Platinum VIP Members</option>
                      <option value="BIRTHDAY_MONTH">Birthday Month Members</option>
                      <option value="INACTIVE_30_DAYS">Inactive 30+ Days</option>
                    </Select>
                  </div>
                  <div>
                    <Label>Approved Meta Template Name</Label>
                    <Input required value={campForm.templateName} onChange={(e) => setCampForm((c) => ({ ...c, templateName: e.target.value }))} className="mt-1" />
                  </div>
                  <div>
                    <Label>Template Preview</Label>
                    <Textarea required value={campForm.messagePreview} onChange={(e) => setCampForm((c) => ({ ...c, messagePreview: e.target.value }))} className="mt-1" />
                  </div>
                  <Button type="submit" variant="gold" className="w-full">Verify Consent &amp; Send Campaign</Button>
                </form>
              </CardContent>
            </Card>
          )}

          <Card className={isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'}>
            <CardHeader><CardTitle>Campaign Delivery Reports</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {campaigns.length === 0 ? (
                <p className="text-sm text-[#71717A]">No campaigns launched yet.</p>
              ) : (
                campaigns.map((camp) => (
                  <div key={camp.id} className="rounded-xl border border-[#EFECE6] p-4 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <h4 className="font-semibold">{camp.name}</h4>
                      <Badge variant="success">{camp.status}</Badge>
                    </div>
                    <p className="text-xs text-[#71717A]">
                      Segment: {camp.segment} • Template: <span className="font-mono">{camp.templateName}</span>
                    </p>
                    <div className="flex flex-wrap gap-4 pt-1 text-xs">
                      <span>Targeted: <strong>{camp.totalTargeted}</strong></span>
                      <span className="text-emerald-700">Consent Verified: <strong>{camp.consentVerifiedCount}</strong></span>
                      <span className="text-amber-700">Suppressed (Opt-Out): <strong>{camp.suppressedCount}</strong></span>
                      <span>Sent: <strong>{camp.sentCount}</strong></span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Inbound WhatsApp Simulator Modal */}
      <Modal open={simOpen} onClose={() => setSimOpen(false)} title="Simulate Customer WhatsApp Message">
        <form onSubmit={handleSimulateInbound} className="space-y-3">
          <p className="text-xs text-[#71717A]">
            Triggers the exact webhook processor, STOP opt-out check, Gemini AI database tools, and real-time inbox updates.
          </p>
          <div>
            <Label>Customer Phone</Label>
            <Input required value={simForm.phone} onChange={(e) => setSimForm((f) => ({ ...f, phone: e.target.value }))} className="mt-1" />
          </div>
          <div>
            <Label>Customer Name</Label>
            <Input required value={simForm.senderName} onChange={(e) => setSimForm((f) => ({ ...f, senderName: e.target.value }))} className="mt-1" />
          </div>
          <div>
            <Label>Message Text</Label>
            <Textarea required value={simForm.text} onChange={(e) => setSimForm((f) => ({ ...f, text: e.target.value }))} className="mt-1" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['Show me new shirts.', 'Do you have black jeans?', 'What are your latest offers?', 'Where is your shop?', 'I want to talk to a staff member.', 'STOP'].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setSimForm((f) => ({ ...f, text: sample }))}
                className="rounded-full border border-[#D6D0C4] px-2.5 py-1 text-[11px] hover:bg-[#EFECE6] cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>
          <Button type="submit" variant="gold" className="w-full">Send Simulated Message</Button>
        </form>
      </Modal>
    </div>
  );
}
