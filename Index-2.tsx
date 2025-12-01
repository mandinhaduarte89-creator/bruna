import { useEffect, useState } from "react";
import { WelcomeScreen } from "@/components/WelcomeScreen";
import { RSVPForm } from "@/components/RSVPForm";
import { SuccessScreen } from "@/components/SuccessScreen";
import { useToast } from "@/hooks/use-toast";
import floralDecoration from "@/assets/floral-decoration.png";

const URL_CONVIDADOS =
  "https://script.google.com/macros/s/AKfycbwTHFW7TcN6QU9OHcDiKtOPV0Ffj9uAjBSVpU0xCY-_P3ni4qsp6IzO0cZZ0Ti5NHoj/exec";
const URL_CONFIRMADOS =
  "https://script.google.com/macros/s/AKfycbwTHFW7TcN6QU9OHcDiKtOPV0Ffj9uAjBSVpU0xCY-_P3ni4qsp6IzO0cZZ0Ti5NHoj/exec";

interface GuestInfo {
  nome: string;
  limite: number;
}

interface Guest {
  nome: string;
  cpf: string;
}

type Screen = "loading" | "welcome" | "form" | "success";

const Index = () => {
  const [screen, setScreen] = useState<Screen>("loading");
  const [guestInfo, setGuestInfo] = useState<GuestInfo | null>(null);
  const [submittedCount, setSubmittedCount] = useState(0);
  const { toast } = useToast();

  useEffect(() => {
    const loadGuestInfo = async () => {
      const params = new URLSearchParams(window.location.search);
      const convidadoNome = params.get("convidado");

      if (!convidadoNome) {
        toast({
          title: "Erro",
          description: "Convidado não especificado no link.",
          variant: "destructive",
        });
        return;
      }

      try {
        console.log('[RSVP] Buscando convidado:', convidadoNome);
        const url = `${URL_CONVIDADOS}?convidado=${encodeURIComponent(convidadoNome)}`;
        console.log('[RSVP] URL completa:', url);
        
        const response = await fetch(url);
        const data = await response.json();
        console.log('[RSVP] Resposta do servidor:', data);

        if (data.status === "erro") {
          toast({
            title: "Erro",
            description: data.mensagem || `Convite não encontrado para: ${convidadoNome}`,
            variant: "destructive",
          });
          return;
        }

        const lista = data.dados;
        if (!lista || lista.length === 0) {
          toast({
            title: "Erro",
            description: `Convite não encontrado para: ${convidadoNome}`,
            variant: "destructive",
          });
          return;
        }

        const info = lista[0];
        
        // Verifica se o limite é zero (já confirmou presença)
        if (info.limite === 0) {
          toast({
            title: "Confirmação já realizada",
            description: "Você já confirmou sua presença anteriormente e não pode confirmar novamente.",
            variant: "destructive",
          });
          setGuestInfo(info);
          setScreen("loading");
          return;
        }
        
        setGuestInfo(info);
        setScreen("welcome");
      } catch (error) {
        console.error('[RSVP] Erro ao carregar informações:', error);
        toast({
          title: "Erro",
          description: "Não foi possível carregar as informações. Tente novamente.",
          variant: "destructive",
        });
      }
    };

    loadGuestInfo();
  }, [toast]);

  const handleContinue = () => {
    setScreen("form");
  };

  const handleSubmit = async (guests: Guest[]) => {
    if (!guestInfo) return;

    // Sanitiza CPFs (remove formatação) e ajusta nomes
    const sanitizedGuests = guests.map((g) => ({
      nome: (g.nome || "").trim(),
      cpf: (g.cpf || "").replace(/\D/g, ""),
    }));

    const payload = {
      convidado: guestInfo.nome,
      convidados: sanitizedGuests,
    };

    console.debug("[RSVP] Enviando dados (fetch):", {
      url: URL_CONFIRMADOS,
      payload,
    });

    const fallbackSubmit = () => {
      console.debug("[RSVP] Usando fallback via iframe/form.");
      return new Promise<void>((resolve) => {
        const iframeName = "hiddenFrame_" + Date.now();
        const iframe = document.createElement("iframe");
        iframe.name = iframeName;
        iframe.style.display = "none";
        iframe.title = "hidden";
        document.body.appendChild(iframe);

        const form = document.createElement("form");
        form.method = "POST";
        form.action = URL_CONFIRMADOS;
        form.target = iframeName;
        form.style.display = "none";

        const convidadoInput = document.createElement("input");
        convidadoInput.type = "hidden";
        convidadoInput.name = "convidado";
        convidadoInput.value = payload.convidado;
        form.appendChild(convidadoInput);

        const convidadosInput = document.createElement("input");
        convidadosInput.type = "hidden";
        convidadosInput.name = "convidados";
        convidadosInput.value = JSON.stringify(payload.convidados);
        form.appendChild(convidadosInput);

        document.body.appendChild(form);

        const cleanup = () => {
          document.body.removeChild(form);
          document.body.removeChild(iframe);
        };

        let finished = false;
        let timeoutId: number | undefined;
        const onDone = () => {
          if (finished) return;
          finished = true;
          if (timeoutId) {
            clearTimeout(timeoutId);
          }
          cleanup();
          resolve();
        };

        // Conclui quando o iframe carrega (não conseguimos ler o conteúdo por CORS)
        iframe.addEventListener("load", () => {
          console.debug("[RSVP] Fallback carregado (load).");
          onDone();
        });

        // Timeout de segurança para evitar travar em caso de ausência de evento
        timeoutId = window.setTimeout(() => {
          console.warn("[RSVP] Fallback timeout atingido, prosseguindo.");
          onDone();
        }, 8000);

        form.submit();
      });
    };

    try {
      // Envia como application/x-www-form-urlencoded para evitar preflight CORS
      const formBody = new URLSearchParams();
      formBody.set("convidado", payload.convidado);
      formBody.set("convidados", JSON.stringify(payload.convidados));
      const response = await fetch(URL_CONFIRMADOS, {
        method: "POST",
        body: formBody,
      });

      const text = await response.text();
      console.debug("[RSVP] Resposta (status):", response.status, response.statusText);
      console.debug("[RSVP] Corpo da resposta (texto):", text);

      let result: any = null;
      try {
        result = text ? JSON.parse(text) : null;
      } catch (e) {
        console.warn("[RSVP] Resposta não é JSON válido. Erro de parse:", e);
      }

      if (!response.ok) {
        console.warn("[RSVP] Resposta não OK. Tentando fallback...");
        await fallbackSubmit();
      } else if (result && result.status === "erro") {
        console.warn("[RSVP] API retornou erro:", result);
        toast({
          title: "Erro",
          description: result.mensagem || "Falha ao enviar dados.",
          variant: "destructive",
        });
        return;
      }

      setSubmittedCount(sanitizedGuests.length);
      setScreen("success");
    } catch (error) {
      console.error("[RSVP] Erro na requisição fetch:", error);
      toast({
        title: "Aviso",
        description: "Não foi possível enviar via API. Tentando método alternativo...",
      });
      try {
        await fallbackSubmit();
        setSubmittedCount(sanitizedGuests.length);
        setScreen("success");
        toast({
          title: "Sucesso",
          description: "Confirmação enviada usando método alternativo.",
        });
      } catch (fallbackErr) {
        console.error("[RSVP] Fallback também falhou:", fallbackErr);
        toast({
          title: "Erro",
          description: "Falha ao enviar dados mesmo com fallback.",
          variant: "destructive",
        });
      }
    }
  };
  if (screen === "loading" || !guestInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="relative min-h-screen">
        <div
          className="fixed inset-0 opacity-5 pointer-events-none"
          style={{
            backgroundImage: `url(${floralDecoration})`,
            backgroundRepeat: "no-repeat",
            backgroundPosition: "top center",
            backgroundSize: "contain",
          }}
        />
        
        {screen === "welcome" && (
          <WelcomeScreen
            guestName={guestInfo.nome}
            guestLimit={guestInfo.limite}
            onContinue={handleContinue}
          />
        )}

        {screen === "form" && (
          <RSVPForm
            guestName={guestInfo.nome}
            guestLimit={guestInfo.limite}
            onSubmit={handleSubmit}
          />
        )}

        {screen === "success" && <SuccessScreen guestCount={submittedCount} />}
      </div>
    </>
  );
};

export default Index;
