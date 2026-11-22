# Home server — guida passo passo

Obiettivo: un server in casa per **foto e file (~2 TB, con margine di crescita)**,
**macchine virtuali** per esperimenti e un posto dove far girare **Claude Code**
e altri servizi 24/7, accessibile da ovunque in modo sicuro.

---

## 1. Lista della spesa

| Cosa | Modello consigliato | Prezzo indicativo |
|---|---|---|
Prezzi migliori trovati a novembre 2026 (da ricontrollare al momento dell'acquisto):

| Cosa | Modello consigliato | Miglior prezzo trovato |
|---|---|---|
| Router | **FRITZ!Box 4690** (WAN 10G, LAN 10G, 3× LAN 2,5G, Wi-Fi 7) | 299,95 € (FRITZshop.it) |
| Server | **Ugreen DXP4800 Plus** (Pentium Gold 8505, 8 GB inclusi, 4 alloggi HDD, 2× M.2, 10GbE + 2,5GbE) | 519,99 € (store Ugreen IT) |
| SSD sistema | **1× NVMe 500 GB** (sistema + VM) | ~104 € |
| Dischi dati | **2× Seagate IronWolf 8 TB ST8000VN004** in mirroring | ~2× 215 € (Trovaprezzi, sped. incl.) |
| Cavo | 1× Cat6/Cat6a dal FRITZ!Box (LAN 10G) al server (porta 10G) | 10 € |
| **Totale** | | **~1.365 €** |
| RAM (dopo) | +32 GB DDR5 SO-DIMM, quando i prezzi scendono | oggi ~390 €+ |
| Backup esterno | Hetzner Storage Box BX21 | ~13 €/mese |

Nel 2026 RAM e SSD costano molto più del normale: si parte con gli 8 GB inclusi
(bastano per Immich + Nextcloud + una VM leggera) e si aggiunge RAM più avanti.
Compra i due HDD da venditori diversi, così vengono da lotti di produzione diversi.

Perché 8 TB per 2 TB di dati: le foto crescono, Immich genera miniature e
transcodifiche, e i dischi grandi costano poco di più per TB.

> Alternativa più economica: Ugreen DXP2800 (N100, 2 alloggi, max 16 GB RAM).
> Va bene per foto/file, ma per le VM è stretto.

**Prima di comprare:** controlla che la porta LAN dell'ONT TIM sia ≥ 2,5 Gbit.
Se è da 1 Gbit, chiedi a TIM la sostituzione.

---

## 2. Architettura

```
Fibra → ONT TIM → [WAN 10G] FRITZ!Box 4690
                               ├─ [LAN 10G]  Server Ugreen DXP4800 Plus
                               ├─ [LAN 2,5G] PC
                               └─ Wi-Fi 7    telefoni / portatili

Server (Proxmox VE)
├─ NVMe 1 TB ......... Proxmox + dischi di sistema delle VM
├─ ZFS mirror "tank" . 2× 8 TB (dati)
├─ VM 100 "servizi" .. Debian 13 + Docker
│    ├─ Immich ........ foto (sostituisce Google Foto)
│    ├─ Nextcloud AIO . file (sostituisce Drive/Dropbox)
│    ├─ Claude Code ... sessioni sempre accese
│    └─ Tailscale ..... accesso remoto + HTTPS
└─ VM 101+ ........... esperimenti, Windows, Home Assistant, ...
```

**Proxmox** gestisce le VM, **ZFS** protegge i dati (mirroring + checksum),
**Docker** dentro una VM tiene i servizi ordinati e facili da spostare.

---

## 3. FRITZ!Box 4690 con TIM FTTH

1. ONT **LAN 1** → porta **WAN 10G** del FRITZ!Box.
2. Procedura guidata → provider **"TIM Fibra (FTTH)"**.
3. Se manuale: **PPPoE**, VLAN attiva **ID 835**, credenziali proposte dal FRITZ!Box.
4. Se non si connette: prova **senza** VLAN (alcuni ONT taggano già).
5. Rete → Rete domestica → assegna al server un **IP fisso** (es. `192.168.178.10`).
6. Aggiorna il FRITZ!OS e cambia la password di amministrazione.

Non serve aprire porte: tutto l'accesso esterno passa da Tailscale.

---

## 4. Installare Proxmox sul server

1. Scarica la ISO di **Proxmox VE** da proxmox.com e scrivila su USB (balenaEtcher/Rufus).
2. Nel BIOS dell'Ugreen: disattiva il watchdog di UGOS e metti la USB come primo boot.
3. Installa Proxmox **sull'NVMe** (filesystem `ext4` o `zfs` single).
   - IP: `192.168.178.10/24`, gateway e DNS: `192.168.178.1`.
4. Dal PC apri `https://192.168.178.10:8006`.
5. Crea il pool dati: **Datacenter → nodo → Disks → ZFS → Create**
   - Nome `tank`, RAID level **Mirror**, seleziona i 2 HDD, compression `lz4`.
6. Esegui gli script di post-installazione (repository no-subscription) oppure,
   a mano, in *Updates → Repositories* disattiva `enterprise` e aggiungi `no-subscription`.

---

## 5. VM "servizi" (Debian + Docker)

Crea la VM 100 da interfaccia Proxmox:

- ISO: Debian 13 netinst · CPU: 4 core, tipo `host` · RAM: 6 GB (12 GB quando aggiungi RAM)
- Disco 1: 64 GB su `local-lvm` (NVMe) → sistema
- Disco 2: 3 TB su `tank` → dati (si può ingrandire in seguito)
- Rete: `vmbr0`, IP fisso `192.168.178.20`
- Opzioni: *QEMU Guest Agent* attivo

Dentro la VM:

```bash
# pacchetti base + guest agent
sudo apt update && sudo apt install -y qemu-guest-agent curl git restic
sudo systemctl enable --now qemu-guest-agent

# disco dati → /mnt/dati
sudo mkfs.ext4 /dev/sdb
sudo mkdir -p /mnt/dati
echo '/dev/sdb /mnt/dati ext4 defaults,noatime 0 2' | sudo tee -a /etc/fstab
sudo mount -a

# Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # poi esci e rientra

# Tailscale
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

Nella console di Tailscale attiva **MagicDNS** e **HTTPS Certificates**:
la VM sarà raggiungibile come `servizi.<tuo-tailnet>.ts.net`.

---

## 6. Foto: Immich

Immich si aggiorna spesso: usa sempre i file **ufficiali** della release.

```bash
mkdir -p ~/docker/immich && cd ~/docker/immich
wget -O docker-compose.yml https://github.com/immich-app/immich/releases/latest/download/docker-compose.yml
wget -O .env https://github.com/immich-app/immich/releases/latest/download/example.env
```

Modifica `.env`:

```ini
UPLOAD_LOCATION=/mnt/dati/immich/library
DB_DATA_LOCATION=/mnt/dati/immich/postgres
TZ=Europe/Rome
DB_PASSWORD=<una-password-lunga-solo-lettere-e-numeri>
```

```bash
docker compose up -d
sudo tailscale serve --bg --https=8443 http://127.0.0.1:2283
```

- Apri `https://servizi.<tailnet>.ts.net:8443`, crea l'account admin.
- Sul telefono: app **Immich** + app **Tailscale**, attiva il backup automatico.
- Import da Google Foto: scarica con Google Takeout e usa `immich-go`.
- In *Administration → Settings → Backup* lascia attivi i dump automatici del database.

---

## 7. File: Nextcloud AIO

Usa il file `docker/nextcloud-aio/compose.yaml` di questa cartella.

```bash
sudo mkdir -p /mnt/dati/nextcloud /mnt/dati/backup-aio
sudo chown -R 33:0 /mnt/dati/nextcloud && sudo chmod 750 /mnt/dati/nextcloud
git clone https://github.com/dabbiee/opus-senese.git ~/opus-senese   # una volta sola
mkdir -p ~/docker/nextcloud-aio
cp ~/opus-senese/home-server/docker/nextcloud-aio/compose.yaml ~/docker/nextcloud-aio/
cd ~/docker/nextcloud-aio && docker compose up -d
sudo tailscale serve --bg --https=443 http://127.0.0.1:11000
```

1. Apri `https://192.168.178.20:8080` (interfaccia AIO, certificato autofirmato: accetta).
2. Salva la passphrase che ti mostra.
3. Dominio: `servizi.<tailnet>.ts.net`.
4. Scegli i container opzionali (consigliati: *Collabora*/*OnlyOffice* se ti servono i documenti).
5. *Backup and restore*: destinazione `/mnt/dati/backup-aio`, backup giornaliero attivo.
6. Client: app **Nextcloud** su PC (sincronizzazione cartelle) e telefono.

---

## 8. Claude Code sul server

Il modello gira nel cloud di Anthropic, ma la sessione (file, comandi, progetti)
vive sul server, sempre accesa.

```bash
curl -fsSL https://claude.ai/install.sh | bash
sudo apt install -y tmux
tmux new -s claude      # sessione che resta viva quando ti scolleghi
claude                  # login la prima volta
```

Da fuori: `ssh` via Tailscale → `tmux attach -t claude`.
Per esperimenti rischiosi, crea una VM dedicata e fai uno **snapshot** Proxmox prima.

---

## 9. Backup (regola 3-2-1)

1. **Copia 1**: i dati sul mirror ZFS (protegge dal guasto di un disco, **non** da cancellazioni/ransomware).
2. **Copia 2**: snapshot ZFS + backup VM di Proxmox (*Datacenter → Backup*, settimanale).
3. **Copia 3 (fuori casa)**: `backup/backup.sh` con restic → Hetzner Storage Box / Backblaze B2.
   Copia le foto di Immich (con i dump del DB) e il backup di Nextcloud AIO (che contiene già file + database),
   così non paghi due volte lo spazio dei file di Nextcloud.

```bash
cd ~/opus-senese/home-server
sudo mkdir -p /etc/restic
sudo cp backup/restic.env.example /etc/restic/env && sudo chmod 600 /etc/restic/env
sudo nano /etc/restic/env                        # repository e password
sudo cp backup/backup.sh /usr/local/bin/ && sudo chmod +x /usr/local/bin/backup.sh
sudo bash -c 'set -a; . /etc/restic/env; restic init'
sudo cp backup/restic-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now restic-backup.timer
```

**Prova un ripristino** almeno una volta (`restic restore latest --target /tmp/prova`):
un backup mai provato non è un backup.

---

## 10. Checklist manutenzione

- [ ] Aggiornamenti mensili: Proxmox (`apt full-upgrade`), VM Debian, `docker compose pull && docker compose up -d`
- [ ] Controllo dischi: Proxmox → Disks (SMART) e `zpool status tank`
- [ ] Scrub ZFS mensile (Proxmox lo programma di default)
- [ ] Verifica mail/log del backup restic
- [ ] Prima di aggiornare Immich: leggi le release notes (a volte ci sono passaggi manuali)
